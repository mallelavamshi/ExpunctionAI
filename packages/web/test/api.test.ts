import { readdirSync, readFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { CaseResult } from "@expunction/reader/core";
import { reviewMessages, templateEmail } from "../server/ai.ts";
import { createApp, type CheckResponse, type PublicStats } from "../server/api.ts";
import type { Env, R2Like } from "../server/env.ts";
import { BASE, loadStore, putCase, saveStore } from "../server/repo.ts";
import { openSqliteD1 } from "../server/sqlite-d1.ts";
import { newId, type ImportJob, type Outreach } from "../server/store.ts";
import worker from "../server/worker.ts";

const REPO = resolve(import.meta.dirname, "../../..");
const SERVER = resolve(import.meta.dirname, "../server");
/** Judged as of this day, so "waiting" stays waiting whatever day the tests run. */
const AS_OF = "2026-12-17";

/** One client of each kind, from the sample firm: see fixtures/truth/<id>.json expectedResult. */
const BASE_CASES = { "bhatt-anish": "eligible", "pacheco-veronica": "waiting", "grissom-tara": "not_eligible" } as const;
const WITH_PDFS = "bhatt-anish";

function memR2(): R2Like {
  const map = new Map<string, Uint8Array>();
  return {
    async get(key) {
      const v = map.get(key);
      return v ? { arrayBuffer: async () => new Uint8Array(v).buffer } : null;
    },
    async put(key, body) {
      map.set(key, typeof body === "string" ? new TextEncoder().encode(body) : body);
    },
  };
}

async function setup(extra: Partial<Env> = {}) {
  const env: Env = { DB: openSqliteD1(":memory:"), FILES: memR2(), ...extra };
  for (const id of Object.keys(BASE_CASES)) {
    const result = JSON.parse(readFileSync(join(REPO, "seed", "cases", `${id}.json`), "utf8")) as CaseResult;
    await putCase(env.DB, BASE, result, "cases");
  }
  const withPdfs = JSON.parse(readFileSync(join(REPO, "seed", "cases", `${WITH_PDFS}.json`), "utf8")) as CaseResult;
  for (const f of withPdfs.files) await env.FILES.put(`pdf/${WITH_PDFS}/${f.file}`, new Uint8Array(readFileSync(join(REPO, "fixtures", "cases", WITH_PDFS, f.file))));
  await env.FILES.put("pages/index.json", JSON.stringify({ folders: [{ caseId: "bell-marcus", files: ["booking-sheet.pdf", "intake-sheet.pdf", "judgment-of-acquittal.pdf"] }] }));
  const pagesDir = join(REPO, "seed", "pages", "bell-marcus");
  for (const name of readdirSync(pagesDir)) await env.FILES.put(`pages/bell-marcus/${name}`, new Uint8Array(readFileSync(join(pagesDir, name))));

  const app = createApp();
  const pending: Promise<unknown>[] = [];
  const execCtx = { waitUntil: (p: Promise<unknown>) => void pending.push(p), passThroughOnException() {}, props: {} };
  const settle = async () => {
    while (pending.length) await Promise.allSettled(pending.splice(0));
  };
  return { env, app, settle, raw: (path: string, init: RequestInit = {}) => app.request(path, init, env, execCtx) };
}

type Setup = Awaited<ReturnType<typeof setup>>;

/** A browser: keeps the xws cookie between requests. */
function browser(t: Setup) {
  let ws: string | undefined;
  const req = async (path: string, init: RequestInit & { json?: unknown } = {}): Promise<Response> => {
    // Like the dashboard, which opens with a check: that is what makes the visitor's copy of the firm.
    if (!ws && path !== "/api/check") await req("/api/check", { json: {} });
    const headers = new Headers(init.headers);
    if (ws) headers.set("cookie", `xws=${ws}`);
    const { json, ...rest } = init;
    if (json !== undefined) {
      headers.set("content-type", "application/json");
      rest.body = JSON.stringify(json);
      rest.method ??= "POST";
    }
    const res = await t.raw(path, { ...rest, headers });
    const set = res.headers.get("set-cookie");
    const m = set?.match(/xws=([^;]+)/);
    if (m) ws = m[1];
    return res;
  };
  return {
    req,
    get ws() {
      return ws;
    },
    check: async () => (await (await req("/api/check", { json: { asOf: AS_OF } })).json()) as CheckResponse,
  };
}

const countWorkspaces = async (env: Env) => (await env.DB.prepare("SELECT COUNT(*) AS n FROM workspaces").first<{ n: number }>())!.n;

/** Answers every Nexus call with a usable tool call. Counts any request not made with test-key. */
function stubNexus(firstName = "Anish") {
  const seen = { calls: 0, badAuth: 0 };
  vi.stubGlobal(
    "fetch",
    vi.fn(async (_url: string, init: RequestInit) => {
      seen.calls++;
      if (new Headers(init.headers).get("authorization") !== "Bearer test-key") {
        seen.badAuth++;
        throw new Error("a Nexus call was made without test-key");
      }
      const tool = (JSON.parse(String(init.body)) as { tools: { function: { name: string } }[] }).tools[0]!.function.name;
      const args =
        tool === "write_email"
          ? templateEmail(firstName)
          : tool === "classify_page"
            ? { doc_type: "dismissal_order", title: "Order of Dismissal", rotation: 0, continues_previous_page: false, confidence: 0.9 }
            : tool === "record_facts"
              ? { facts: [] }
              : tool === "report_issues"
                ? { issues: [] }
                : { text: "" };
      return Response.json({
        model: "stub-model",
        choices: [{ message: { tool_calls: [{ function: { name: tool, arguments: JSON.stringify(args) } }] } }],
        usage: { prompt_tokens: 1, completion_tokens: 1 },
      });
    }),
  );
  return seen;
}

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("workspaces", () => {
  it("gives each new visitor their own private copy of the firm", async () => {
    const t = await setup();
    const a = browser(t);
    const first = await a.req("/api/check", { json: {} });
    expect(first.status).toBe(200);
    expect(first.headers.get("set-cookie")).toMatch(/^xws=[0-9a-z]+;.*HttpOnly/i);
    expect(first.headers.get("set-cookie")).toMatch(/SameSite=Lax/i);
    expect(first.headers.get("set-cookie")).not.toMatch(/Secure/i);

    const again = await a.req("/api/check", { json: {} });
    expect(again.headers.get("set-cookie")).toBeNull();

    const b = browser(t);
    await b.check();
    expect(b.ws).toBeTruthy();
    expect(b.ws).not.toBe(a.ws);

    expect((await a.req("/api/outreach/bhatt-anish/draft", { method: "POST" })).status).toBe(200);
    const inA = (await a.check()).cases.find((c) => c.caseId === "bhatt-anish")!;
    const inB = (await b.check()).cases.find((c) => c.caseId === "bhatt-anish")!;
    expect(inA.lead.outreach).toBeDefined();
    expect(inB.lead.outreach).toBeUndefined();
  });

  it("/api/check returns the sample firm's cases, judged, with today's limits", async () => {
    const t = await setup();
    const r = await browser(t).check();
    expect(Object.fromEntries(r.cases.map((c) => [c.caseId, c.judgment.best?.status]))).toEqual(BASE_CASES);
    expect(r.cases.every((c) => c.source === "cases")).toBe(true);
    expect(r.firm.hosted).toBe(false);
    expect(r.firm.nexusConfigured).toBe(false);
    expect(r.firm.workspace).toBe("private");
    expect(r.firm.limits).toEqual({ importsLeft: 3, draftsLeft: 20 });
  });

  it("resets a workspace to the sample firm", async () => {
    const t = await setup();
    const a = browser(t);
    const key = (await a.check()).cases.find((c) => c.caseId === "bhatt-anish")!.facts[0]!.key;
    expect((await a.req("/api/confirm", { json: { caseId: "bhatt-anish", key, answer: { value: "checked" } } })).status).toBe(200);
    expect((await a.check()).cases.find((c) => c.caseId === "bhatt-anish")!.confirmations[key]).toEqual({ value: "checked" });

    const reset = await a.req("/api/workspace/reset", { method: "POST" });
    expect(reset.status).toBe(200);
    expect(await reset.json()).toEqual({ ok: true });
    expect((await a.check()).cases.find((c) => c.caseId === "bhatt-anish")!.confirmations).toEqual({});
  });

  it("the scheduled job deletes workspaces unseen for a day, and keeps fresh ones", async () => {
    const t = await setup();
    const old = browser(t);
    const fresh = browser(t);
    await old.check();
    await fresh.check();
    const twoDaysAgo = new Date(Date.now() - 2 * 24 * 3600_000).toISOString();
    await t.env.DB.prepare("UPDATE workspaces SET last_seen = ? WHERE id = ?").bind(twoDaysAgo, old.ws).run();

    await worker.scheduled({}, t.env);

    const ids = (await t.env.DB.prepare("SELECT id FROM workspaces").all<{ id: string }>()).results.map((r) => r.id);
    expect(ids).toEqual([fresh.ws]);
  });
});

describe("client addresses", () => {
  it("uses the client-mail.test domain, which can never be a real address", async () => {
    const t = await setup();
    const hargrove = JSON.parse(readFileSync(join(REPO, "seed", "cases", "hargrove-daniel.json"), "utf8")) as CaseResult;
    await putCase(t.env.DB, BASE, hargrove, "cases");
    const r = await browser(t).check();
    expect(r.cases.find((c) => c.caseId === "hargrove-daniel")!.lead.email).toBe("daniel.hargrove@client-mail.test");
    expect(r.cases.find((c) => c.caseId === "bhatt-anish")!.lead.email).toBe("anish.bhatt@client-mail.test");
  });
});

describe("client portal", () => {
  it("opens on a phone with no cookie and records the visit in the workspace that sent it", async () => {
    const t = await setup();
    const a = browser(t);
    expect((await a.req("/api/outreach/bhatt-anish/draft", { method: "POST" })).status).toBe(200);
    const sent = await a.req("/api/outreach/bhatt-anish/send", { method: "POST" });
    expect(sent.status).toBe(200);
    const { token } = (await sent.json()) as { token: string };

    const phone = await t.raw(`/api/portal/${token}`);
    expect(phone.status).toBe(200);
    expect(phone.headers.get("set-cookie")).toBeNull();
    expect(((await phone.json()) as { firstName: string }).firstName).toBe("Anish");
    expect((await a.check()).cases.find((c) => c.caseId === "bhatt-anish")!.lead.stage).toBe("opened");

    const unknown = await t.raw("/api/portal/p_notarealtoken1");
    expect(unknown.status).toBe(404);
    expect(await unknown.json()).toEqual({ error: "This link isn't valid. Please call the office." });
  });
});

describe("AI limits", () => {
  it("allows 20 drafts a day, then gives the template with a limit message", async () => {
    const t = await setup({ NEXUS_API_KEY: "test-key" });
    const seen = stubNexus();
    const a = browser(t);
    for (let i = 0; i < 20; i++) {
      const r = await a.req("/api/outreach/bhatt-anish/draft", { method: "POST" });
      expect(r.status).toBe(200);
      const o = (await r.json()) as Outreach & { limited?: string };
      expect(o.source).toBe("ai");
      expect(o.limited).toBeUndefined();
    }
    const r = await a.req("/api/outreach/bhatt-anish/draft", { method: "POST" });
    expect(r.status).toBe(200);
    const o = (await r.json()) as Outreach & { limited?: string };
    expect(o.source).toBe("template");
    expect(o.checks.every((c) => c.ok)).toBe(true);
    expect(o.limited).toContain("midnight US Central");
    expect(seen.badAuth).toBe(0);
    expect(seen.calls).toBe(20);
    const check = await a.check();
    expect(check.firm.limits.draftsLeft).toBe(0);
    expect(check.firm.nexusConfigured).toBe(true);
    // The draft keeps why it is a template, so the page can say so after a reload.
    expect(check.cases.find((c) => c.caseId === "bhatt-anish")!.lead.outreach!.limited).toContain("midnight US Central");
  });

  it("refuses a 4th import the same day", async () => {
    const t = await setup({ NEXUS_API_KEY: "test-key" });
    const seen = stubNexus();
    const a = browser(t);
    for (let i = 0; i < 3; i++) {
      expect((await a.req("/api/imports", { json: { caseId: "bell-marcus" } })).status).toBe(200);
      await t.settle();
    }
    const fourth = await a.req("/api/imports", { json: { caseId: "bell-marcus" } });
    expect(fourth.status).toBe(429);
    expect(((await fourth.json()) as { error: string }).error).toContain("midnight US Central");
    expect((await a.check()).firm.limits.importsLeft).toBe(0);
    expect(seen.badAuth).toBe(0);
  });

  it("without a key, drafts from the template and calls nothing", async () => {
    const t = await setup();
    const fetchStub = vi.fn(async () => {
      throw new Error("fetch must not be called");
    });
    vi.stubGlobal("fetch", fetchStub);
    const a = browser(t);
    const r = await a.req("/api/outreach/bhatt-anish/draft", { method: "POST" });
    expect(r.status).toBe(200);
    const o = (await r.json()) as Outreach & { limited?: string };
    expect(o.source).toBe("template");
    expect(o.limited).toBeUndefined();
    const imp = await a.req("/api/imports", { json: { caseId: "bell-marcus" } });
    expect(imp.status).toBe(409);
    expect(((await imp.json()) as { error: string }).error).toContain("NEXUS_API_KEY is not set");
    expect(fetchStub).not.toHaveBeenCalled();
    const events = (await a.check()).firm.aiEvents;
    expect(events[0]).toMatchObject({ outcome: "fallback", note: "NEXUS_API_KEY is not set" });
  });
});

describe("the proofread", () => {
  it("tells the proofreader the day the petition is filed, which the limitations box counts to", () => {
    const system = reviewMessages("=== CRT-ACR-101 ===", "2026-12-18")[0]!.content;
    expect(system).toContain("files this petition on 12/18/2026");
  });
});

describe("seed mode", () => {
  const SEED_AT = "2026-03-02T15:00:00.000Z";

  it("ignores x-seed-clock unless SEED_MODE is on", async () => {
    const t = await setup();
    const a = browser(t);
    const r = await a.req("/api/outreach/bhatt-anish/draft", { method: "POST", headers: { "x-seed-clock": SEED_AT, "x-seed-workspace": BASE } });
    const o = (await r.json()) as Outreach;
    expect(o.draftedAt.slice(0, 10)).not.toBe("2026-03-02");
    expect((await loadStore(t.env.DB, BASE)).outreach["bhatt-anish"]).toBeUndefined();
  });

  it("with SEED_MODE, uses the clock and the given workspace, BASE included", async () => {
    const t = await setup({ SEED_MODE: "1" });
    const before = await countWorkspaces(t.env);
    const r = await t.raw("/api/outreach/bhatt-anish/draft", { method: "POST", headers: { "x-seed-clock": SEED_AT, "x-seed-workspace": BASE } });
    expect(r.status).toBe(200);
    expect(r.headers.get("set-cookie")).toBeNull();
    expect(((await r.json()) as Outreach).draftedAt).toBe(SEED_AT);
    expect((await loadStore(t.env.DB, BASE)).outreach["bhatt-anish"]?.draftedAt).toBe(SEED_AT);
    expect(await countWorkspaces(t.env)).toBe(before);
  });
});

describe("files", () => {
  it("serves only PDFs the case read, from this workspace's cases", async () => {
    const t = await setup();
    const a = browser(t);
    const result = JSON.parse(readFileSync(join(REPO, "seed", "cases", `${WITH_PDFS}.json`), "utf8")) as CaseResult;
    const file = result.files[0]!.file;
    const ok = await a.req(`/api/files/${WITH_PDFS}/${file}`);
    expect(ok.status).toBe(200);
    expect(ok.headers.get("content-type")).toBe("application/pdf");
    expect(new TextDecoder().decode((await ok.arrayBuffer()).slice(0, 5))).toBe("%PDF-");

    expect((await a.req(`/api/files/${WITH_PDFS}/not-in-the-case.pdf`)).status).toBe(404);
    expect((await a.req(`/api/files/pacheco-veronica/${file}`)).status).toBe(404);
  });
});

describe("public stats", () => {
  it("counts the sample firm without creating a workspace or a cookie", async () => {
    const t = await setup();
    const before = await countWorkspaces(t.env);
    const r = await t.raw("/api/public/stats");
    expect(r.status).toBe(200);
    expect(r.headers.get("set-cookie")).toBeNull();
    const stats = (await r.json()) as PublicStats;
    expect(stats.clients).toBe(3);
    expect(await countWorkspaces(t.env)).toBe(before);
  });

  it("gives the landing page its numbers: eligibility, the next 90 days, unread folders and every AI step by model", async () => {
    const t = await setup({ SEED_MODE: "1" });
    const stats = (await (await t.raw("/api/public/stats", { headers: { "x-seed-clock": `${AS_OF}T18:00:00.000Z` } })).json()) as PublicStats;
    const reads = Object.keys(BASE_CASES).map((id) => (JSON.parse(readFileSync(join(REPO, "seed", "cases", `${id}.json`), "utf8")) as CaseResult).totals);
    const models = new Map<string, number>();
    for (const r of reads) for (const [m, n] of Object.entries(r.models)) models.set(m, (models.get(m) ?? 0) + n);
    const ms = reads.map((r) => r.ms).sort((x, y) => x - y);

    expect(stats.firm).toEqual({ name: "Quintavalle Defense Law", city: "Houston" });
    expect(stats.asOf).toBe(AS_OF);
    expect(stats.eligibleNow).toBe(1);
    expect(stats.waiting).toBe(1);
    expect(stats.upcoming).toEqual(["2027-02-14"]); // pacheco-veronica, 59 days out
    expect(stats.unread).toBe(1); // bell-marcus, in pages/index.json and not read
    expect(stats.ai.steps).toBe(reads.reduce((n, r) => n + r.calls, 0));
    expect(stats.ai.models).toEqual([...models].map(([model, calls]) => ({ model, calls })).sort((x, y) => y.calls - x.calls || x.model.localeCompare(y.model)));
    expect(stats.ai.medianReadSeconds).toBe(Math.round(ms[1]! / 100) / 10);
  });
});

describe("imports", () => {
  it("reads a prepared folder in the background into this workspace only", async () => {
    const t = await setup({ NEXUS_API_KEY: "test-key" });
    const seen = stubNexus();
    const a = browser(t);
    const folders = (await (await a.req("/api/imports/folders")).json()) as { folders: { caseId: string; imported: boolean; running: boolean }[] };
    expect(folders.folders).toEqual([{ caseId: "bell-marcus", files: ["booking-sheet.pdf", "intake-sheet.pdf", "judgment-of-acquittal.pdf"], imported: false, running: false }]);

    const r = await a.req("/api/imports", { json: { caseId: "bell-marcus" } });
    expect(r.status).toBe(200);
    expect(((await r.json()) as ImportJob).status).toBe("running");
    await t.settle();

    const mine = await a.check();
    expect(mine.firm.imports[0]!.status).toBe("done");
    expect(mine.cases.find((c) => c.caseId === "bell-marcus")?.source).toBe("inbox");
    const after = (await (await a.req("/api/imports/folders")).json()) as { folders: { imported: boolean }[] };
    expect(after.folders[0]!.imported).toBe(true);

    const other = await browser(t).check();
    expect(other.cases.map((c) => c.caseId)).not.toContain("bell-marcus");
    expect(seen.calls).toBeGreaterThan(0);
    expect(seen.badAuth).toBe(0);
  });

  it("a read cut off before it finished shows as failed after 2 minutes, and the folder can be read again", async () => {
    const t = await setup({ NEXUS_API_KEY: "test-key" });
    stubNexus();
    const a = browser(t);
    await a.check();
    const s = await loadStore(t.env.DB, a.ws!);
    const cut = structuredClone(s);
    cut.imports.push({ id: "imp_cut", folder: "bell-marcus", caseId: "bell-marcus", startedAt: new Date(Date.now() - 3 * 60_000).toISOString(), status: "running", progress: ["page 1"] });
    await saveStore(t.env.DB, a.ws!, s, cut);

    const job = (await a.check()).firm.imports.find((j) => j.id === "imp_cut")!;
    expect(job.status).toBe("failed");
    expect(job.error).toContain("stopped before it finished");
    const folders = (await (await a.req("/api/imports/folders")).json()) as { folders: { running: boolean }[] };
    expect(folders.folders[0]!.running).toBe(false);
    expect((await a.req("/api/imports", { json: { caseId: "bell-marcus" } })).status).toBe(200);
  });

  it("answers 404 for a folder that isn't waiting", async () => {
    const t = await setup({ NEXUS_API_KEY: "test-key" });
    stubNexus();
    expect((await browser(t).req("/api/imports", { json: { caseId: "nobody-here" } })).status).toBe(404);
  });
});

describe("worker-safe imports", () => {
  it("no server file but sqlite-d1.ts imports node:fs, node:path, node:sqlite or the Node reader", () => {
    const bad = /from\s+["'](node:fs|node:path|node:sqlite|@expunction\/reader)["']/;
    const offenders = readdirSync(SERVER)
      .filter((f) => f.endsWith(".ts") && f !== "sqlite-d1.ts")
      .filter((f) => bad.test(readFileSync(join(SERVER, f), "utf8")));
    expect(offenders).toEqual([]);
  });
});

describe("browser-safe imports", () => {
  it("no browser file reaches, through its relative value imports, a module that needs Node", () => {
    const SRC = resolve(import.meta.dirname, "../src");
    const NODE_ONLY = /from\s+["'](node:[a-z_]+)["']/;
    const seen = new Set<string>();
    const offenders: string[] = [];
    const walk = (file: string, via: string[]) => {
      if (seen.has(file)) return;
      seen.add(file);
      const text = readFileSync(file, "utf8");
      if (NODE_ONLY.test(text)) offenders.push([...via, file].map((f) => f.slice(f.indexOf("web") + 4)).join(" -> "));
      // Value imports only: "import type" lines vanish from the bundle.
      for (const m of text.matchAll(/^import\s+(?!type\b)[^;]*?from\s+["'](\.{1,2}\/[^"'?]+\.tsx?)["']/gm)) walk(resolve(file, "..", m[1]!), [...via, file]);
    };
    const all = (dir: string): string[] => readdirSync(dir, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? all(join(dir, e.name)) : /\.tsx?$/.test(e.name) ? [join(dir, e.name)] : []));
    for (const f of all(SRC)) walk(f, []);
    expect(offenders).toEqual([]);
  });
});

describe("one visitor can't hurt the others", () => {
  const SEED_AT = "2026-12-10T15:00:00.000Z";

  it("private links and sessions are long, unguessable ids", () => {
    const a = newId("p");
    expect(a).toMatch(/^p_[a-z0-9]{28,}$/);
    expect(newId("p")).not.toBe(a);
  });

  it("40 identity checks at once can't get past the lockout", async () => {
    const t = await setup();
    const a = browser(t);
    await a.check();
    expect((await a.req("/api/outreach/bhatt-anish/draft", { method: "POST" })).status).toBe(200);
    const { token } = (await (await a.req("/api/outreach/bhatt-anish/send", { method: "POST" })).json()) as { token: string };
    const c = (await a.check()).cases.find((x) => x.caseId === "bhatt-anish")!;
    const guess = (dob: string) =>
      t.raw(`/api/portal/${token}/verify`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ lastName: c.lead.lastName, dob }) });
    const results = await Promise.all(Array.from({ length: 40 }, (_, i) => guess(`1990-01-${String((i % 28) + 1).padStart(2, "0")}`)));
    expect(results.filter((r) => r.status === 200)).toHaveLength(0);
    const right = await guess(c.judgment.person.dateOfBirth!);
    expect(right.status).toBe(423);
    expect((await loadStore(t.env.DB, a.ws!)).portals[token]!.lockedAt).toBeTruthy();
  });

  it("each copy of the sample firm gets its own private links, which open on a phone", async () => {
    const t = await setup({ SEED_MODE: "1" });
    const asBase = { "x-seed-clock": SEED_AT, "x-seed-workspace": BASE };
    expect((await t.raw("/api/outreach/bhatt-anish/draft", { method: "POST", headers: asBase })).status).toBe(200);
    const { token: baseToken } = (await (await t.raw("/api/outreach/bhatt-anish/send", { method: "POST", headers: asBase })).json()) as { token: string };

    const a = browser(t);
    await a.check();
    const b = browser(t);
    await b.check();
    const tokenOf = async (ws: string) => {
      const s = await loadStore(t.env.DB, ws);
      const [tok] = Object.keys(s.portals);
      expect(s.portals[tok!]!.token).toBe(tok);
      expect(s.outreach["bhatt-anish"]!.token).toBe(tok);
      expect(s.messages.find((m) => m.direction === "out")!.body).toContain(`/portal/${tok}`);
      expect(JSON.stringify(s)).not.toContain(baseToken);
      return tok!;
    };
    const ta = await tokenOf(a.ws!);
    const tb = await tokenOf(b.ws!);
    expect(ta).not.toBe(tb);
    expect((await t.raw(`/api/portal/${ta}`)).status).toBe(200);
    expect((await t.raw(`/api/portal/${baseToken}`)).status).toBe(404);
    expect((await loadStore(t.env.DB, BASE)).portals[baseToken]).toBeTruthy();
  });

  it("only opening the dashboard makes a copy of the firm", async () => {
    const t = await setup();
    const before = await countWorkspaces(t.env);
    const stray = await t.raw("/api/does-not-exist");
    expect(stray.status).toBe(401);
    expect(((await stray.json()) as { error: string }).error).toContain("Reload");
    expect((await t.raw("/api/outreach/bhatt-anish/draft", { method: "POST" })).status).toBe(401);
    expect(await countWorkspaces(t.env)).toBe(before);
    expect((await t.raw("/api/check", { method: "POST", headers: { "content-type": "application/json" }, body: "{}" })).status).toBe(200);
    expect(await countWorkspaces(t.env)).toBe(before + 1);
  });

  it("one network makes at most 50 copies a day", async () => {
    const t = await setup();
    const open = (ip: string) => t.raw("/api/check", { method: "POST", headers: { "content-type": "application/json", "cf-connecting-ip": ip }, body: "{}" });
    for (let i = 0; i < 50; i++) expect((await open("203.0.113.9")).status).toBe(200);
    const over = await open("203.0.113.9");
    expect(over.status).toBe(429);
    expect(((await over.json()) as { error: string }).error).toMatch(/this network/i);
    expect((await open("198.51.100.4")).status).toBe(200);
  });

  it("one network gets 60 AI drafts a day, however many copies it opens", async () => {
    const t = await setup({ NEXUS_API_KEY: "test-key" });
    const seen = stubNexus();
    const visitor = async () => {
      let ws: string | undefined;
      const req = async (path: string, init: RequestInit = {}) => {
        const headers = new Headers(init.headers);
        headers.set("cf-connecting-ip", "203.0.113.20");
        if (ws) headers.set("cookie", `xws=${ws}`);
        const r = await t.raw(path, { ...init, headers });
        ws ??= r.headers.get("set-cookie")?.match(/xws=([^;]+)/)?.[1];
        return r;
      };
      await req("/api/check", { method: "POST", headers: { "content-type": "application/json" }, body: "{}" });
      return req;
    };
    for (let v = 0; v < 3; v++) {
      const req = await visitor();
      for (let i = 0; i < 20; i++) expect(((await (await req("/api/outreach/bhatt-anish/draft", { method: "POST" })).json()) as Outreach).source).toBe("ai");
    }
    const fourth = await visitor();
    const o = (await (await fourth("/api/outreach/bhatt-anish/draft", { method: "POST" })).json()) as Outreach;
    expect(o.source).toBe("template");
    expect(o.limited).toContain("this network");
    expect(seen.calls).toBe(60);
  });
});
