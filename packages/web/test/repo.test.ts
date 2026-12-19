import { describe, expect, it } from "vitest";
import type { CaseResult } from "@expunction/reader";
import type { Db } from "../server/db.ts";
import { emptyDirectory } from "../server/directory.ts";
import {
  BASE,
  deleteStale,
  createWorkspace,
  touchWorkspace,
  findPortalWorkspace,
  listCases,
  loadStore,
  putCase,
  resetWorkspace,
  saveStore,
} from "../server/repo.ts";
import { openSqliteD1 } from "../server/sqlite-d1.ts";
import type { Message, Store } from "../server/store.ts";

const NOW = "2026-12-17T12:00:00.000Z";

const emptyStore = (): Store => ({
  version: 1,
  confirmations: {},
  outreach: {},
  messages: [],
  portals: {},
  explanations: {},
  payments: [],
  petitions: {},
  aiEvents: [],
  imports: [],
  directory: emptyDirectory(),
  settings: {},
});

const message = (id: string, body = "Hello"): Message => ({
  id,
  at: NOW,
  caseId: "C1",
  direction: "out",
  channel: "email",
  to: "client@example.com",
  subject: "Your record",
  body,
});

/** A firm with two records of every kind. */
function sample(): Store {
  const s = emptyStore();
  for (const c of ["C1", "C2"]) {
    s.confirmations[c] = { "1.offense": { value: "Theft" }, "1.date": { reject: true } };
    s.outreach[c] = {
      caseId: c,
      draft: { subject: `About ${c}`, body: "We can help." },
      checks: [{ id: "names", ok: true, detail: "" }],
      source: "ai",
      model: "kimi",
      draftedAt: NOW,
      token: `tok_${c}`,
    };
    s.portals[`tok_${c}`] = { token: `tok_${c}`, caseId: c, createdAt: NOW, attempts: 0 };
    s.explanations[c] = { caseId: c, text: "Eligible.", checks: [], source: "template", at: NOW, remedy: "expunction", status: "eligible" };
    s.petitions[`P_${c}`] = {
      id: `P_${c}`,
      caseId: c,
      chargeId: "1",
      remedy: "expunction",
      cite: "Tex. Code Crim. Proc. art. 55A",
      text: "Petition text",
      draftedAt: NOW,
      status: "draft",
      history: [{ at: NOW, status: "draft" }],
    };
  }
  // ids deliberately out of alphabetical order, so order must come from seq
  s.messages = [message("m_b", "first"), message("m_a", "second")];
  s.payments = [
    { id: "pay_z", caseId: "C1", amount: 500, at: NOW, method: "in_app_checkout", note: "deposit" },
    { id: "pay_y", caseId: "C2", amount: 250, at: NOW, method: "in_app_checkout", note: "fee" },
  ];
  s.aiEvents = [
    { id: "ai_2", at: NOW, caseId: "C1", checks: [], outcome: "used", step: "outreach", target: "C1", model: "kimi", ms: 10, tokensIn: 5, tokensOut: 6, attempts: 1 },
    { id: "ai_1", at: NOW, caseId: "C2", checks: [], outcome: "fallback", step: "explain", target: "C2", model: "kimi", ms: 10, tokensIn: 5, tokensOut: 6, attempts: 2 },
  ];
  s.imports = [
    { id: "imp_9", folder: "inbox/a", caseId: "C1", startedAt: NOW, status: "done", progress: ["read"] },
    { id: "imp_8", folder: "inbox/b", caseId: "C2", startedAt: NOW, status: "running", progress: [] },
  ];
  s.directory = { barNumber: "24001234", agencies: { dps: { mail: "PO Box 1", email: "dps@example.gov", source: "site" } } };
  return s;
}

async function withBase(): Promise<Db> {
  const db = openSqliteD1(":memory:");
  await saveStore(db, BASE, emptyStore(), sample());
  return db;
}

const clone = (s: Store): Store => structuredClone(s);

/** A copy's store with its own portal tokens put back to BASE's (tok_<case>), to compare the rest. */
function asBase(s: Store): Store {
  let json = JSON.stringify(s);
  for (const p of Object.values(s.portals)) json = json.split(p.token).join(`tok_${p.caseId}`);
  return JSON.parse(json) as Store;
}

const caseResult = (caseId: string, readAt = NOW): CaseResult => ({
  caseId,
  readAt,
  files: [],
  segments: [],
  facts: [],
  events: [],
  totals: { ms: 0, calls: 0, tokensIn: 0, tokensOut: 0, models: {}, verification: { verified: 0, needs_confirmation: 0, illegible: 0, quote_not_found: 0, value_mismatch: 0 } },
});

describe("loadStore / saveStore", () => {
  it("round-trips a full store, arrays in order", async () => {
    const db = openSqliteD1(":memory:");
    const store = sample();
    await saveStore(db, "ws1", emptyStore(), store);
    const loaded = await loadStore(db, "ws1");
    expect(loaded).toEqual(store);
    expect(loaded.messages.map((m) => m.id)).toEqual(["m_b", "m_a"]);
    expect(loaded.payments.map((p) => p.id)).toEqual(["pay_z", "pay_y"]);
  });

  it("gives an empty store for a workspace with no rows", async () => {
    const db = openSqliteD1(":memory:");
    expect(await loadStore(db, "nobody")).toEqual(emptyStore());
  });

  it("writes only what changed", async () => {
    const db = await withBase();
    const before = await loadStore(db, BASE);

    const a = clone(before);
    a.outreach.C1!.approvedAt = NOW;
    expect(await saveStore(db, BASE, before, a)).toBe(1);

    const b = clone(a);
    b.messages.push(message("m_new"));
    expect(await saveStore(db, BASE, a, b)).toBe(1);

    const c = clone(b);
    delete c.petitions.P_C2;
    expect(await saveStore(db, BASE, b, c)).toBe(1);

    expect(await saveStore(db, BASE, c, clone(c))).toBe(0);
    expect(await loadStore(db, BASE)).toEqual(c);
  });

  it("keeps both changes when two saves start from the same store", async () => {
    const db = await withBase();
    const before = await loadStore(db, BASE);

    const a = clone(before);
    a.outreach.C1!.sentAt = NOW;
    const b = clone(before);
    b.petitions.P_C2!.status = "filed";
    await Promise.all([saveStore(db, BASE, before, a), saveStore(db, BASE, before, b)]);

    const after = await loadStore(db, BASE);
    expect(after.outreach.C1!.sentAt).toBe(NOW);
    expect(after.petitions.P_C2!.status).toBe("filed");
  });

  it("keeps both messages appended from the same store, with different seq", async () => {
    const db = await withBase();
    const before = await loadStore(db, BASE);

    const a = clone(before);
    a.messages.push(message("m_x"));
    const b = clone(before);
    b.messages.push(message("m_y"));
    await Promise.all([saveStore(db, BASE, before, a), saveStore(db, BASE, before, b)]);

    const after = await loadStore(db, BASE);
    expect(after.messages.map((m) => m.id)).toEqual(["m_b", "m_a", "m_x", "m_y"]);
    const rows = await db
      .prepare("SELECT seq FROM records WHERE workspace_id = ? AND kind = 'messages' AND id IN ('m_x', 'm_y')")
      .bind(BASE)
      .all<{ seq: number }>();
    expect(rows.results).toHaveLength(2);
    expect(rows.results[0]!.seq).not.toBe(rows.results[1]!.seq);
  });
});

describe("workspaces", () => {
  it("creates a copy of BASE, separate from it, and finds it again", async () => {
    const db = await withBase();
    const base = await loadStore(db, BASE);

    const ws = { id: await createWorkspace(db, NOW) };
    expect(ws.id).toMatch(/^[0-9a-z]{24}$/);
    const mine = await loadStore(db, ws.id);
    expect(asBase(mine)).toEqual(base);
    // the copy's private links are its own: new tokens, carried by the portal and the outreach that sent it
    const tokens = Object.keys(mine.portals);
    expect(tokens).toHaveLength(2);
    for (const t of tokens) {
      expect(t).toMatch(/^p_[a-z0-9]{28,}$/);
      expect(mine.portals[t]!.token).toBe(t);
      expect(mine.outreach[mine.portals[t]!.caseId]!.token).toBe(t);
    }

    const edited = clone(mine);
    edited.outreach.C1!.draft.body = "Changed";
    edited.messages.push(message("m_mine"));
    delete edited.petitions.P_C1;
    await saveStore(db, ws.id, mine, edited);
    expect(await loadStore(db, BASE)).toEqual(base);
    expect(await loadStore(db, ws.id)).toEqual(edited);

    expect(await touchWorkspace(db, ws.id, "2026-12-18T00:00:00.000Z")).toBe(true);
    const seen = await db.prepare("SELECT last_seen FROM workspaces WHERE id = ?").bind(ws.id).first<{ last_seen: string }>();
    expect(seen?.last_seen).toBe("2026-12-18T00:00:00.000Z");

    // BASE, an unknown id and no id are not workspaces to use; the caller makes a new one.
    expect(await touchWorkspace(db, BASE, NOW)).toBe(false);
    expect(await touchWorkspace(db, "nosuchworkspace", NOW)).toBe(false);
    expect(await touchWorkspace(db, undefined, NOW)).toBe(false);
    expect(await createWorkspace(db, NOW)).not.toBe(ws.id);
  });

  it("does not copy cases into a new workspace", async () => {
    const db = await withBase();
    await putCase(db, BASE, caseResult("C1"), "fixtures");
    const ws = { id: await createWorkspace(db, NOW) };
    const own = await db.prepare("SELECT COUNT(*) AS n FROM cases WHERE workspace_id = ?").bind(ws.id).first<{ n: number }>();
    expect(own?.n).toBe(0);
  });

  it("resets a workspace to BASE, dropping its own cases, but never BASE", async () => {
    const db = await withBase();
    const base = await loadStore(db, BASE);
    const ws = { id: await createWorkspace(db, NOW) };
    const mine = await loadStore(db, ws.id);
    const edited = clone(mine);
    edited.messages.push(message("m_mine"));
    edited.directory.barNumber = "1";
    delete edited.portals.tok_C1;
    await saveStore(db, ws.id, mine, edited);
    await putCase(db, ws.id, caseResult("C9"), "upload");

    await resetWorkspace(db, ws.id, NOW);
    expect(asBase(await loadStore(db, ws.id))).toEqual(base);
    expect((await listCases(db, ws.id)).map((c) => c.result.caseId)).toEqual([]);

    await expect(resetWorkspace(db, BASE, NOW)).rejects.toThrow();
    expect(await loadStore(db, BASE)).toEqual(base);
  });
});

describe("findPortalWorkspace", () => {
  it("finds a token in the given workspace, or the one workspace that minted it", async () => {
    const db = await withBase();
    const one = { id: await createWorkspace(db, NOW) };
    const two = { id: await createWorkspace(db, NOW) };

    const s = await loadStore(db, one.id);
    const minted = clone(s);
    minted.portals.tok_new = { token: "tok_new", caseId: "C1", createdAt: NOW, attempts: 0 };
    await saveStore(db, one.id, s, minted);

    expect(await findPortalWorkspace(db, "tok_new", one.id)).toBe(one.id);
    expect(await findPortalWorkspace(db, "tok_new", undefined)).toBe(one.id);
    expect(await findPortalWorkspace(db, "tok_new", two.id)).toBe(one.id);
    // each copy of BASE's links has its own token, found from a phone with no cookie
    const twos = Object.values((await loadStore(db, two.id)).portals).find((p) => p.caseId === "C1")!.token;
    expect(twos).not.toBe("tok_C1");
    expect(await findPortalWorkspace(db, twos, undefined)).toBe(two.id);
    expect(await findPortalWorkspace(db, twos, one.id)).toBe(two.id);
    // BASE's own tokens belong to no workspace
    expect(await findPortalWorkspace(db, "tok_C1", two.id)).toBeNull();
    expect(await findPortalWorkspace(db, "tok_C1", undefined)).toBeNull();
    expect(await findPortalWorkspace(db, "tok_C1", BASE)).toBeNull();
    expect(await findPortalWorkspace(db, "tok_none", undefined)).toBeNull();
  });

  it("picks the most recently seen workspace when several have the token", async () => {
    const db = await withBase();
    const old = { id: await createWorkspace(db, "2026-12-01T00:00:00.000Z") };
    const recent = { id: await createWorkspace(db, "2026-12-10T00:00:00.000Z") };
    for (const ws of [old.id, recent.id]) {
      const s = await loadStore(db, ws);
      const t = clone(s);
      t.portals.tok_dup = { token: "tok_dup", caseId: "C1", createdAt: NOW, attempts: 0 };
      await saveStore(db, ws, s, t);
    }
    expect(await findPortalWorkspace(db, "tok_dup", undefined)).toBe(recent.id);
  });
});

describe("cases", () => {
  it("shows BASE's cases plus the workspace's own, its own replacing BASE's", async () => {
    const db = await withBase();
    await putCase(db, BASE, caseResult("C2"), "fixtures");
    await putCase(db, BASE, caseResult("C1"), "fixtures");
    const one = { id: await createWorkspace(db, NOW) };
    const two = { id: await createWorkspace(db, NOW) };

    await putCase(db, one.id, caseResult("C1", "2026-12-17T13:00:00.000Z"), "reread");
    await putCase(db, one.id, caseResult("C3"), "upload");
    await putCase(db, one.id, caseResult("C3", "2026-12-17T14:00:00.000Z"), "upload again");

    const mine = await listCases(db, one.id);
    expect(mine.map((c) => [c.result.caseId, c.source])).toEqual([
      ["C1", "reread"],
      ["C2", "fixtures"],
      ["C3", "upload again"],
    ]);
    expect(mine[0]!.result).toEqual(caseResult("C1", "2026-12-17T13:00:00.000Z"));

    const theirs = await listCases(db, two.id);
    expect(theirs.map((c) => [c.result.caseId, c.source])).toEqual([
      ["C1", "fixtures"],
      ["C2", "fixtures"],
    ]);
  });
});

describe("deleteStale", () => {
  it("removes old workspaces with their records, cases and usage, never BASE", async () => {
    const db = await withBase();
    await putCase(db, BASE, caseResult("C1"), "fixtures");
    const old = { id: await createWorkspace(db, "2026-12-01T00:00:00.000Z") };
    const fresh = { id: await createWorkspace(db, "2026-12-17T00:00:00.000Z") };
    await putCase(db, old.id, caseResult("C5"), "upload");
    await db.prepare("INSERT INTO usage (workspace_id, day, kind, count) VALUES (?, '2026-12-01', 'ai', 3)").bind(old.id).run();
    await db.prepare("INSERT INTO usage (workspace_id, day, kind, count) VALUES (?, '2026-12-17', 'ai', 1)").bind(fresh.id).run();
    const base = await loadStore(db, BASE);

    const day = 24 * 60 * 60 * 1000;
    expect(await deleteStale(db, Date.parse(NOW), 7 * day)).toBe(1);

    const count = async (table: string, ws: string) =>
      (await db.prepare(`SELECT COUNT(*) AS n FROM ${table} WHERE ${table === "workspaces" ? "id" : "workspace_id"} = ?`).bind(ws).first<{ n: number }>())?.n;
    for (const table of ["workspaces", "records", "cases", "usage"]) expect(await count(table, old.id)).toBe(0);
    expect(await count("workspaces", fresh.id)).toBe(1);
    expect(await count("usage", fresh.id)).toBe(1);
    expect(asBase(await loadStore(db, fresh.id))).toEqual(base);
    expect(await loadStore(db, BASE)).toEqual(base);
    expect((await listCases(db, BASE)).map((c) => c.result.caseId)).toEqual(["C1"]);

    expect(await deleteStale(db, Date.parse(NOW), 7 * day)).toBe(0);
  });
});
