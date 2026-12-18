import { z } from "zod";
import type { AiEvent } from "./types.ts";
import { decodeEntities } from "./verify.ts";

/**
 * Every AI step in Expunction AI goes through Nexus Auto (model "auto").
 * Nexus picks the model per call; the response names it, and we keep it.
 *
 * Claude is reachable only when a call passes mayUseClaude AND ANTHROPIC_API_KEY
 * is set. The reader never does, so raw case documents stay on Fireworks-hosted
 * open models. (No Provider Key is connected in Nexus, so nothing else adds one.)
 */
const baseUrl = () => process.env.NEXUS_BASE_URL ?? "https://api.fireworks.ai/inference/v1";

export type ContentPart = { type: "text"; text: string } | { type: "image_url"; image_url: { url: string } };
export type Message = { role: "system" | "user" | "assistant"; content: string | ContentPart[] };

type ChatResponse = {
  model: string;
  choices: { finish_reason?: string; message: { content?: string | null; tool_calls?: { function: { name: string; arguments: string } }[] } }[];
  usage?: { prompt_tokens?: number; completion_tokens?: number };
};

function apiKey(given?: string): string {
  const key = given ?? process.env.NEXUS_API_KEY;
  if (!key) throw new Error("NEXUS_API_KEY is not set. Create a key in Nexus Settings -> API Keys and set it in your environment or .env.");
  return key;
}

function deepDecode(v: unknown): unknown {
  if (typeof v === "string") return decodeEntities(v);
  if (Array.isArray(v)) return v.map(deepDecode);
  if (v && typeof v === "object") return Object.fromEntries(Object.entries(v).map(([k, x]) => [k, deepDecode(x)]));
  return v;
}

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

/** One call's limit. Reads take a few seconds a call; one that hasn't answered by now won't, and a caller waiting on it would never finish. */
const CALL_TIMEOUT_MS = 30_000;

/** POST to Nexus, giving up after CALL_TIMEOUT_MS. */
async function send(body: object, headers: Record<string, string>, key?: string): Promise<{ ok: boolean; status: number; json: unknown; text: string }> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), CALL_TIMEOUT_MS);
  try {
    const res = await fetch(`${baseUrl()}/chat/completions`, {
      method: "POST",
      headers: { Authorization: `Bearer ${apiKey(key)}`, "Content-Type": "application/json", "X-Title": "Expunction AI", ...headers },
      body: JSON.stringify(body),
      signal: controller.signal,
    });
    return res.ok ? { ok: true, status: res.status, json: await res.json(), text: "" } : { ok: false, status: res.status, json: null, text: (await res.text()).slice(0, 300) };
  } catch (e) {
    if (controller.signal.aborted) throw new Error(`Nexus took longer than ${CALL_TIMEOUT_MS / 1000} s to answer.`);
    throw e;
  } finally {
    clearTimeout(timer);
  }
}

async function post(body: object, headers: Record<string, string>, key?: string): Promise<ChatResponse> {
  for (let attempt = 0; ; attempt++) {
    const res = await send(body, headers, key);
    if (res.ok) return res.json as ChatResponse;
    const text = res.text;
    if ((res.status === 429 || res.status >= 500) && attempt < 3) {
      await sleep(800 * 2 ** attempt);
      continue;
    }
    throw new Error(`Nexus ${res.status}: ${text}`);
  }
}

/**
 * Ask Nexus Auto to "call" one tool whose arguments match `schema`, and return
 * the parsed arguments. Retries once with the validation error if they don't fit.
 */
export async function record<S extends z.ZodType>(opts: {
  step: AiEvent["step"];
  target: string;
  tool: string;
  description: string;
  schema: S;
  messages: Message[];
  maxTokens?: number;
  mayUseClaude?: boolean;
  /** Sent as reasoning_effort. "none" stops a routed reasoning model from thinking past the token limit. */
  reasoningEffort?: "none" | "low" | "medium" | "high";
  /** The Nexus key. Without it, NEXUS_API_KEY from the environment (the CLI). */
  apiKey?: string;
}): Promise<{ data: z.infer<S>; event: AiEvent }> {
  const { $schema: _drop, ...parameters } = z.toJSONSchema(opts.schema) as Record<string, unknown>;
  const headers: Record<string, string> = {};
  if (opts.mayUseClaude && process.env.ANTHROPIC_API_KEY) headers["x-anthropic-api-key"] = process.env.ANTHROPIC_API_KEY;

  const messages = [...opts.messages];
  const event: AiEvent = { step: opts.step, target: opts.target, model: "", ms: 0, tokensIn: 0, tokensOut: 0, attempts: 0 };
  let lastError = "";
  for (let attempt = 1; attempt <= 2; attempt++) {
    const t0 = performance.now();
    const res = await post(
      {
        model: "auto",
        messages,
        max_tokens: opts.maxTokens ?? 1500,
        temperature: 0,
        tools: [{ type: "function", function: { name: opts.tool, description: opts.description, parameters } }],
        tool_choice: { type: "function", function: { name: opts.tool } },
        ...(opts.reasoningEffort ? { reasoning_effort: opts.reasoningEffort } : {}),
      },
      headers,
      opts.apiKey,
    );
    event.ms += performance.now() - t0;
    event.attempts = attempt;
    event.model = res.model;
    event.tokensIn += res.usage?.prompt_tokens ?? 0;
    event.tokensOut += res.usage?.completion_tokens ?? 0;

    const msg = res.choices[0]?.message;
    const call = msg?.tool_calls?.find((c) => c.function.name === opts.tool) ?? msg?.tool_calls?.[0];
    let raw: unknown;
    try {
      raw = call ? JSON.parse(call.function.arguments) : JSON.parse(msg?.content ?? "");
    } catch {
      const cut = res.choices[0]?.finish_reason === "length";
      lastError = call ? "arguments were not valid JSON" : cut ? `reply hit the ${opts.maxTokens ?? 1500}-token limit before calling ${opts.tool}` : `no ${opts.tool} call in the reply`;
      messages.push({ role: "user", content: `That reply was not usable (${lastError}). Call ${opts.tool} again with valid arguments.` });
      continue;
    }
    const parsed = opts.schema.safeParse(deepDecode(raw));
    if (parsed.success) {
      event.ms = Math.round(event.ms);
      return { data: parsed.data, event };
    }
    lastError = z.prettifyError(parsed.error).slice(0, 600);
    messages.push({ role: "user", content: `Your ${opts.tool} arguments did not match the schema:\n${lastError}\nCall ${opts.tool} again with corrected arguments.` });
  }
  event.ms = Math.round(event.ms);
  throw new RecordError(`${opts.step} ${opts.target}: ${lastError}`, event);
}

/** A record() call that gave no usable answer. Carries the event so the tokens it spent can still be logged. */
export class RecordError extends Error {
  constructor(
    message: string,
    readonly event: AiEvent,
  ) {
    super(message);
  }
}
