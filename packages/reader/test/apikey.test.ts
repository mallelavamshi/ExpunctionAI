import { afterEach, describe, expect, it, vi } from "vitest";
import { z } from "zod";
import { readPages, record } from "../src/core.ts";

type Call = { auth: string | null; tool: string };

/** A fetch stub that answers each Nexus call with a tool call fitting the requested tool. */
function stubNexus(calls: Call[]) {
  vi.stubGlobal("fetch", async (_url: string, init: RequestInit) => {
    const body = JSON.parse(String(init.body)) as { tools: { function: { name: string } }[] };
    const tool = body.tools[0]!.function.name;
    calls.push({ auth: new Headers(init.headers).get("authorization"), tool });
    const args =
      tool === "classify_page"
        ? { doc_type: "dismissal_order", title: "Order of Dismissal", rotation: 0, continues_previous_page: false, confidence: 0.9 }
        : tool === "record_facts"
          ? { facts: [] }
          : { word: "hi" };
    return Response.json({
      model: "stub-model",
      choices: [{ message: { tool_calls: [{ function: { name: tool, arguments: JSON.stringify(args) } }] } }],
      usage: { prompt_tokens: 1, completion_tokens: 1 },
    });
  });
}

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("apiKey", () => {
  it("record sends opts.apiKey when given", async () => {
    const calls: Call[] = [];
    stubNexus(calls);
    const r = await record({
      step: "outreach",
      target: "t",
      tool: "say",
      description: "say a word",
      schema: z.object({ word: z.string() }),
      messages: [{ role: "user", content: "hi" }],
      apiKey: "given-key",
    });
    expect(r.data.word).toBe("hi");
    expect(calls).toEqual([{ auth: "Bearer given-key", tool: "say" }]);
  });

  it("readPages passes apiKey to every classify and extract call", async () => {
    const calls: Call[] = [];
    stubNexus(calls);
    const page = { file: "order.pdf", page: 1, text: "ORDER OF DISMISSAL", hasTextLayer: true };
    const result = await readPages("case-1", [page], { apiKey: "given-key" });
    expect(result.caseId).toBe("case-1");
    expect(calls.map((c) => c.tool)).toEqual(["classify_page", "record_facts"]);
    expect(calls.every((c) => c.auth === "Bearer given-key")).toBe(true);
  });
});

describe("a Nexus call that never answers", () => {
  it("gives up after a time limit instead of waiting forever", async () => {
    vi.stubGlobal("fetch", (_url: string, init: RequestInit) => {
      const signal = init.signal;
      expect(signal).toBeInstanceOf(AbortSignal);
      return new Promise((_resolve, reject) => signal!.addEventListener("abort", () => reject(signal!.reason)));
    });
    vi.useFakeTimers();
    try {
      const call = record({
        step: "outreach",
        target: "t",
        tool: "say",
        description: "say a word",
        schema: z.object({ word: z.string() }),
        messages: [{ role: "user", content: "hi" }],
        apiKey: "given-key",
      });
      const failed = expect(call).rejects.toThrow(/took longer than/);
      await vi.advanceTimersByTimeAsync(120_000);
      await failed;
    } finally {
      vi.useRealTimers();
    }
  });
});
