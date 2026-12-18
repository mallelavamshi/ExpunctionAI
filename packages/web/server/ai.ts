/**
 * The web app's own Nexus Auto steps. Each one asks model "auto" for a draft, then code checks the
 * draft (server/checks.ts) before anyone sees it. A draft that fails gets one retry with the
 * failures spelled out; if that fails too, a fixed template is used and the event says so.
 *
 * No step passes an Anthropic key, so Nexus Auto routes them to Fireworks-hosted open models,
 * like the reader.
 *
 * The Nexus key comes from the Worker's env, never process.env. With no key, or with today's
 * budget used (server/limits.ts), nothing is called: the template (or a code-only check) is used.
 */
import { z } from "zod";
import { record, RecordError, type AiEvent, type Message } from "@expunction/reader/core";
import { allOk, checkExplanation, checkOutreach, monthDayYear, screenReviewIssues, type Check } from "./checks.ts";
import { takeAi } from "./limits.ts";
import { blanksBlockingReady } from "./petition.ts";
import { ctx, newId, now, today, update, type AppAiEvent, type Draft, type PetitionIssue } from "./store.ts";

export const NO_KEY = "NEXUS_API_KEY is not set";

/**
 * The key to call Nexus with, after taking one draft from today's budget; or why there is no call.
 * `limited` is set only when a budget is used up.
 */
async function draftKey(): Promise<{ apiKey: string } | { apiKey: null; note: string; limited?: string }> {
  const { env, ws, net } = ctx();
  if (!env.NEXUS_API_KEY) return { apiKey: null, note: NO_KEY };
  const taken = await takeAi(env.DB, ws, "draft", today(), net);
  if (!taken.ok) return { apiKey: null, note: taken.message, limited: taken.message };
  return { apiKey: env.NEXUS_API_KEY };
}

const noCall = (step: AiEvent["step"], target: string): AiEvent => ({ step, target, model: "", ms: 0, tokensIn: 0, tokensOut: 0, attempts: 0 });

export const FIRM = {
  name: "Quintavalle Defense Law",
  lawyer: "Ana Quintavalle",
  phone: "(713) 555-0148",
  city: "Houston",
  /** The office's mailing address and e-mail, as the forms' contact blocks ask for them. */
  address: "1 Quintavalle Plaza, Suite 400, Houston, TX 77002",
  email: "office@quintavalle-law.test",
};

function log(caseId: string, event: AiEvent, checks: Check[], outcome: AppAiEvent["outcome"], note?: string, rejected?: AppAiEvent["rejected"]): AppAiEvent {
  const e: AppAiEvent = { ...event, id: newId("ai"), at: now(), caseId, checks, outcome, ...(note ? { note } : {}), ...(rejected?.length ? { rejected } : {}) };
  update((s) => {
    s.aiEvents.push(e);
  });
  return e;
}

function merge(a: AiEvent, b: AiEvent): AiEvent {
  return { ...b, ms: a.ms + b.ms, tokensIn: a.tokensIn + b.tokensIn, tokensOut: a.tokensOut + b.tokensOut, attempts: a.attempts + b.attempts };
}

const failures = (checks: Check[]) =>
  checks
    .filter((c) => !c.ok)
    .map((c) => `- ${c.id}: ${c.detail}`)
    .join("\n");

/** Draft, check, maybe retry once, else fall back. Shared by every drafting step. */
async function draftChecked<T>(opts: {
  caseId: string;
  step: AiEvent["step"];
  target: string;
  tool: string;
  description: string;
  schema: z.ZodType<T>;
  messages: Message[];
  check: (draft: T) => Check[];
  fallback: () => T;
  show: (draft: T) => string;
}): Promise<{ draft: T; checks: Check[]; source: "ai" | "template"; model?: string; event: AppAiEvent; limited?: string }> {
  const key = await draftKey();
  if (key.apiKey === null) {
    const draft = opts.fallback();
    const event = log(opts.caseId, noCall(opts.step, opts.target), opts.check(draft), "fallback", key.note);
    return { draft, checks: event.checks, source: "template", event, ...(key.limited ? { limited: key.limited } : {}) };
  }
  const apiKey = key.apiKey;
  const ask = (messages: Message[]) =>
    record({ step: opts.step, target: opts.target, tool: opts.tool, description: opts.description, schema: opts.schema, messages, maxTokens: 3000, apiKey });
  let first;
  try {
    first = await ask(opts.messages);
  } catch (e) {
    const draft = opts.fallback();
    const spent = e instanceof RecordError ? e.event : { step: opts.step, target: opts.target, model: "", ms: 0, tokensIn: 0, tokensOut: 0, attempts: 0 };
    const event = log(opts.caseId, spent, opts.check(draft), "failed", (e as Error).message.slice(0, 200));
    return { draft, checks: event.checks, source: "template", event };
  }
  const checks1 = opts.check(first.data);
  if (allOk(checks1)) return { draft: first.data, checks: checks1, source: "ai", model: first.event.model, event: log(opts.caseId, first.event, checks1, "used") };

  const retryMessages: Message[] = [
    ...opts.messages,
    { role: "assistant", content: JSON.stringify(first.data) },
    { role: "user", content: `That draft failed these checks:\n${failures(checks1)}\nWrite it again and fix every one. Call ${opts.tool}.` },
  ];
  let second;
  try {
    second = await ask(retryMessages);
  } catch {
    second = null;
  }
  const event = second ? merge(first.event, second.event) : first.event;
  const failedIds = (cs: Check[]) => cs.filter((c) => !c.ok).map((c) => c.id);
  const rejected = [{ text: opts.show(first.data), failed: failedIds(checks1) }];
  if (second) {
    const checks2 = opts.check(second.data);
    if (allOk(checks2)) return { draft: second.data, checks: checks2, source: "ai", model: second.event.model, event: log(opts.caseId, event, checks2, "retried", `first draft failed: ${failedIds(checks1).join(", ")}`, rejected) };
    rejected.push({ text: opts.show(second.data), failed: failedIds(checks2) });
  }
  const draft = opts.fallback();
  const checks = opts.check(draft);
  return { draft, checks, source: "template", event: log(opts.caseId, event, checks, "fallback", `both drafts failed: ${[...new Set(rejected.flatMap((r) => r.failed))].join(", ")}`, rejected) };
}

// ---------- 1. First-contact email ----------

const EmailSchema = z.object({
  subject: z.string().describe("Short subject line, 3 to 70 characters, no legal words."),
  body: z.string().describe("Plain-text email body, at most 120 words."),
});

export function templateEmail(firstName: string): Draft {
  return {
    subject: `A note from ${FIRM.name}`,
    body: `Hi ${firstName},\n\nIt's ${FIRM.lawyer} from ${FIRM.name}. We have an update that may help you, and checking it costs nothing. For your privacy, please confirm it's you before we share anything: {{portal_link}}\n\nIf you'd rather not hear from us, reply STOP.\n\n${FIRM.lawyer}\n${FIRM.name}\n${FIRM.phone}`,
  };
}

/**
 * The model is given only the client's first name and the firm's details: nothing about the case.
 * The checks still look for every case detail (cause number, court, dates, offense words) in case
 * the model invents one.
 */
export async function draftOutreach(caseId: string, firstName: string, forbidden: string[]) {
  const messages: Message[] = [
    {
      role: "system",
      content: [
        `You write first-contact emails for ${FIRM.name}, a Texas law firm, to people it represented years ago.`,
        "The email goes out before the reader has proved who they are, and someone else may read it first.",
        "So it must not hint at any legal matter: no arrest, charge, court, record, criminal, police, jail, expunction, nondisclosure, offense, case details, dates or places.",
        "Say only that the firm has an update that may help them, that checking is free, and that they confirm their identity on a private page before anything is shared.",
        "Rules: greet them by first name; include the exact placeholder {{portal_link}} once, on its own; no other links; tell them they can reply STOP to hear nothing more;",
        `sign off with "${FIRM.lawyer}" and "${FIRM.name}"; plain text only, no markdown; at most 120 words; warm, short and human, not salesy.`,
        'Do not use the words "promise", "guarantee", "definitely" or "certain" at all, not even to say you cannot promise something.',
      ].join(" "),
    },
    { role: "user", content: `First name: ${firstName}\nLawyer: ${FIRM.lawyer}\nFirm: ${FIRM.name}\nFirm phone: ${FIRM.phone}\nWrite the email. Call write_email.` },
  ];
  return draftChecked({
    caseId,
    step: "outreach",
    target: `email to ${firstName}`,
    tool: "write_email",
    description: "Return the subject and plain-text body of the email.",
    schema: EmailSchema,
    messages,
    check: (d) => checkOutreach(d, { firstName, firmName: FIRM.name, lawyerName: FIRM.lawyer, forbidden }),
    fallback: () => templateEmail(firstName),
    show: (d) => `${d.subject}\n\n${d.body}`,
  });
}

// ---------- 2. Plain-language explanation for the client portal ----------

const ExplainSchema = z.object({ text: z.string().describe("The explanation, 40 to 140 words, plain text.") });

export type ExplainInput = {
  firstName: string;
  remedy: "expunction" | "nondisclosure";
  status: "eligible" | "waiting";
  eligibleOn: string | null;
  reasons: string[];
  fee: number;
};

export function templateExplanation(i: ExplainInput): string {
  const what =
    i.remedy === "expunction"
      ? "an expunction, which destroys the records of the arrest so you can lawfully deny it in most situations"
      : "an order of nondisclosure, which seals the record from most employers and landlords while courts and some agencies can still see it";
  const when = i.status === "eligible" ? "You appear to qualify now." : `You appear to qualify starting ${monthDayYear(i.eligibleOn ?? "")}.`;
  return `Hi ${i.firstName}, our review of your old file suggests you may be able to get ${what}. ${when} This is based on the court papers we have; ${FIRM.lawyer}, your attorney, reviews everything before anything is filed, and the court makes the final decision. Our flat fee is $${i.fee.toLocaleString("en-US")}, which covers preparing and filing the petition. If you'd like us to go ahead, choose "Yes, go ahead" below.`;
}

export async function explainForClient(caseId: string, i: ExplainInput) {
  const messages: Message[] = [
    {
      role: "system",
      content: [
        `You explain legal results in plain words to a former client of ${FIRM.name}, a Texas law firm. They have already proved who they are.`,
        `Write 50 to 130 words, plain text, warm and clear, at about an 8th-grade reading level. Address them by first name.`,
        "Say the review is based on the court papers in the firm's file (not on anything the client told you).",
        i.remedy === "expunction"
          ? 'Name the remedy as "expunction" and say in one sentence what it does.'
          : 'Name the remedy as "nondisclosure" (an order of nondisclosure) and say in one sentence what it does and that some agencies can still see the record.',
        i.status === "eligible"
          ? "Say they appear to qualify now. Do not say they must wait."
          : `Say they appear to qualify starting ${monthDayYear(i.eligibleOn ?? "")}, and write that date exactly like that.`,
        `Include this idea in your own words, and use the word "attorney": ${FIRM.lawyer}, your attorney, reviews everything before anything is filed, and the court makes the final decision.`,
        `Mention the flat fee of $${i.fee.toLocaleString("en-US")}.`,
        'Do not use the words "promise", "guarantee", "definitely" or "certain" at all, not even to say you cannot promise something.',
        'Do not say the record "will be" cleared, sealed or erased; say "may". No markdown, no links, no legal citations.',
      ].join(" "),
    },
    { role: "user", content: `First name: ${i.firstName}\nWhy the rules say so:\n${i.reasons.map((r) => `- ${r}`).join("\n")}\nCall write_explanation.` },
  ];
  return draftChecked({
    caseId,
    step: "explain",
    target: `explanation for ${i.firstName}`,
    tool: "write_explanation",
    description: "Return the plain-language explanation.",
    schema: ExplainSchema,
    messages,
    check: (d) => checkExplanation(d.text, { remedy: i.remedy, status: i.status, eligibleOn: i.eligibleOn }),
    fallback: () => ({ text: templateExplanation(i) }),
    show: (d) => d.text,
  });
}

// ---------- 3. Proofreading a petition draft ----------

export const ReviewSchema = z.object({
  issues: z
    .array(
      z.object({
        quote: z.string().describe("Exact text copied from the draft that the issue is about."),
        problem: z.string().describe("What is wrong, in one sentence."),
        suggestion: z.string().describe("How to fix it, in one sentence."),
      }),
    )
    .max(12),
});

export type PetitionReview = {
  issues: PetitionIssue[];
  dropped: number;
  droppedWhy?: { notInDraft: number; outdatedLaw: number; blanks: number; cleared: number };
  model: string;
  /** Set when today's budget is used, so only the code check ran. */
  limited?: string;
};

/** The review without a model: one issue per [blank] still to fill. */
function codeReview(text: string): PetitionReview {
  const issues = blanksBlockingReady(text).map((b) => ({ quote: b, problem: "This blank is still to be filled.", suggestion: "Fill it in before marking the petition ready." }));
  return { issues, dropped: 0, model: "code check" };
}

/** What the proofreader is told, and the packet's text it reads. */
export function reviewMessages(text: string, filedOn: string): Message[] {
  const [y, m, d] = filedOn.split("-");
  const filed = `${Number(m)}/${Number(d)}/${y}`;
  return [
    {
      role: "system",
      content: [
        "You proofread a draft Texas petition (expunction under Code of Criminal Procedure Chapter 55A, or nondisclosure under Government Code Chapter 411, Subchapter E-1) before a lawyer files it.",
        "Texas moved its expunction law from Chapter 55 to Chapter 55A on January 1, 2025, so the draft cites Chapter 55A articles such as 55A.002, 55A.052, 55A.053, 55A.054 and 55A.253. Never suggest Chapter 55, art. 55.01 or art. 55.02: they were repealed.",
        "The draft is the packet of official court forms as text: each filled field on its own line, the form's printed label then its value, grouped by form (=== ... ===) and section (-- ... --); a line starting [x] is a ticked box. The labels are the forms' own wording, so don't report their style, and sections with nothing to fill are left out, so section numbers can skip.",
        `The lawyer files this petition on ${filed}. A wait or limitations period the forms say has passed "before the filing of this petition" runs from the offense or the disposition to ${filed}: it usually runs out years after a dismissal, which is not a contradiction.`,
        "The forms name a charge's court by kind and number (County Court # 1 for County Court at Law No. 1), and the current address is the one the client confirmed, which can be the address at arrest: neither is an issue.",
        "The firm's rules engine already decided which law applies, and the page already lists every [bracketed blank], so skip both.",
        "Report only: names, dates or cause numbers that disagree with each other inside the draft; text that is garbled, cut off or misspelled; a section that contradicts another; and wording that would confuse the court.",
        "For each issue copy the exact words from the draft that it is about into quote. If there are no problems, return an empty list. Do not invent facts.",
      ].join(" "),
    },
    { role: "user", content: `Draft:\n\n${text}\n\nCall report_issues.` },
  ];
}

/** Issues whose quote isn't in the draft are dropped: the model made them up. */
export async function reviewPetition(caseId: string, petitionId: string, text: string, filedOn: string = today()): Promise<PetitionReview> {
  const key = await draftKey();
  if (key.apiKey === null) {
    const review = codeReview(text);
    log(caseId, noCall("review", petitionId), [], "fallback", key.note);
    return { ...review, ...(key.limited ? { limited: key.limited } : {}) };
  }
  const messages = reviewMessages(text, filedOn);
  let reply;
  try {
    reply = await record({
      step: "review",
      target: petitionId,
      tool: "report_issues",
      description: "Return every problem found in the draft.",
      schema: ReviewSchema,
      messages,
      maxTokens: 3000,
      // Without this, a routed reasoning model spent 8,000 tokens thinking and never called the tool.
      reasoningEffort: "none",
      apiKey: key.apiKey,
    });
  } catch (err) {
    if (err instanceof RecordError) log(caseId, err.event, [], "failed", err.message.slice(0, 200));
    throw err;
  }
  const { data, event } = reply;
  const { kept, notInDraft, outdatedLaw, blanks, cleared } = screenReviewIssues<PetitionIssue>(data.issues, text);
  const checks: Check[] = [
    { id: "quotes_in_draft", ok: notInDraft.length === 0, detail: notInDraft.length ? `${notInDraft.length} issue(s) quoted text that is not in the draft` : "every issue quotes the draft" },
    { id: "current_law", ok: outdatedLaw.length === 0, detail: outdatedLaw.length ? `${outdatedLaw.length} issue(s) pushed the repealed Chapter 55` : "no repealed citations suggested" },
    { id: "not_a_blank", ok: true, detail: blanks.length ? `${blanks.length} issue(s) only repeated a [blank] the page already lists` : "no repeated blanks" },
    { id: "something_to_fix", ok: true, detail: cleared.length ? `${cleared.length} issue(s) said themselves that nothing needs changing` : "every issue asks for a change" },
  ];
  const bad = [...notInDraft.map((i) => ({ i, why: "quotes_in_draft" })), ...outdatedLaw.map((i) => ({ i, why: "current_law" }))];
  const rejected = bad.length ? bad.map(({ i, why }) => ({ text: `"${i.quote}": ${i.problem} ${i.suggestion}`, failed: [why] })) : undefined;
  log(caseId, event, checks, bad.length ? "dropped_some" : "used", undefined, rejected);
  return { issues: kept, dropped: bad.length, droppedWhy: { notInDraft: notInDraft.length, outdatedLaw: outdatedLaw.length, blanks: blanks.length, cleared: cleared.length }, model: event.model };
}
