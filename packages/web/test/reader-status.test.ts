/** Whether reading new files works on this site: the key is set, and the reading service accepts it. */
import { afterEach, describe, expect, it, vi } from "vitest";
import { loadStore } from "../server/repo.ts";
import { browser, setup, type Setup } from "./helpers.ts";

afterEach(() => vi.unstubAllGlobals());

const answering = (status: number) => vi.fn(async () => new Response("{}", { status }));
const status = async (t: Setup) => (await (await t.raw("/api/public/reader-status")).json()) as { ready: boolean; problem: string | null };

describe("whether reading new files works on this site", () => {
  it("says no key is set when there is none, without asking the service", async () => {
    const f = answering(200);
    vi.stubGlobal("fetch", f);
    const t = await setup();
    expect(await status(t)).toEqual({ ready: false, problem: "no_key" });
    expect(f).not.toHaveBeenCalled();
  });

  it("asks the service with the key, through a call that costs nothing, and says reading works when it accepts it", async () => {
    const f = answering(200);
    vi.stubGlobal("fetch", f);
    const t = await setup({ NEXUS_API_KEY: "accepted-key-1" });
    expect(await status(t)).toEqual({ ready: true, problem: null });
    expect(f).toHaveBeenCalledWith("https://api.fireworks.ai/inference/v1/models", expect.objectContaining({ headers: { authorization: "Bearer accepted-key-1" } }));
    expect((await browser(t).check()).firm.readerReady).toBe(true);
  });

  it("switches reading off when the service refuses the key", async () => {
    vi.stubGlobal("fetch", answering(401));
    const t = await setup({ NEXUS_API_KEY: "refused-key-1" });
    expect(await status(t)).toEqual({ ready: false, problem: "key_refused" });
    expect((await browser(t).check()).firm.readerReady).toBe(false);
  });

  it("asks at most once in five minutes for the same key", async () => {
    const f = answering(200);
    vi.stubGlobal("fetch", f);
    const t = await setup({ NEXUS_API_KEY: "accepted-key-2" });
    await status(t);
    await status(t);
    expect(f).toHaveBeenCalledTimes(1);
  });

  it("leaves reading on when the service can't be reached, and says so", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => {
        throw new Error("network down");
      }),
    );
    const t = await setup({ NEXUS_API_KEY: "unreachable-key-1" });
    expect(await status(t)).toEqual({ ready: true, problem: "unreachable" });
  });

  it("a read the service refuses switches reading off and tells the visitor plainly", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => new Response(JSON.stringify({ error: { message: "The API key you provided is invalid.", code: "UNAUTHORIZED" } }), { status: 401 })),
    );
    const t = await setup({ NEXUS_API_KEY: "refused-key-2" });
    const a = browser(t);
    expect((await a.req("/api/imports", { json: { caseId: "bell-marcus" } })).status).toBe(200);
    await t.settle();
    const job = (await loadStore(t.env.DB, a.ws!)).imports.find((j) => j.caseId === "bell-marcus")!;
    expect(job.status).toBe("failed");
    expect(job.error).toBe("Reading new files is switched off on this site right now. Everything already read works as usual.");
    expect((await a.check()).firm.readerReady).toBe(false);
  });
});
