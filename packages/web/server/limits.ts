/**
 * Daily AI budgets, counted in the usage table by day in America/Chicago.
 * Imports (reading a client's file) have no limit: anyone trying the site can read as many files as they like.
 * Per workspace: 20 drafts (client explanations and petition proofreads).
 * Per network (the visitor's IP, hashed with the day, kept under workspace "net:<hash>"): 60 drafts and
 * 50 new copies of the sample firm, so opening fresh copies can't drain the site.
 * For the whole site: 400 Nexus calls for drafts, kept under workspace "*"; a draft costs 2.
 * Each count is checked and raised in one statement, so two requests at once can't both take the last one.
 */
import type { Day } from "@expunction/judge";
import type { Db } from "./db.ts";

export type AiKind = "import" | "draft";

const PER_WORKSPACE = { draft: 20 };
const PER_NETWORK = { draft: 60 };
const COPIES_PER_NETWORK = 50;
const SITE = "*";
const SITE_CALLS = 400;
const CALLS = { draft: 2 };

const RESET = "reset at midnight US Central time.";
const MESSAGES = {
  draft: `Today's ${PER_WORKSPACE.draft} AI drafts for this workspace are used. They ${RESET}`,
};
const NETWORK_MESSAGES = {
  draft: `Today's ${PER_NETWORK.draft} AI drafts for this network are used. They ${RESET}`,
};
export const TOO_MANY_COPIES = `This network has opened ${COPIES_PER_NETWORK} copies of the sample firm today, the most for a day. Keep using an open one, or come back after midnight US Central time.`;
const SITE_MESSAGE = `Expunction AI has used today's AI budget. It resets at midnight US Central time.`;

/** Add `by` to a count and return the new count. */
async function bump(db: Db, ws: string, day: Day, kind: string, by: number): Promise<number> {
  const row = await db
    .prepare(
      `INSERT INTO usage (workspace_id, day, kind, count) VALUES (?, ?, ?, ?)
       ON CONFLICT (workspace_id, day, kind) DO UPDATE SET count = count + excluded.count
       RETURNING count`,
    )
    .bind(ws, day, kind, by)
    .first<{ count: number }>();
  return row?.count ?? by;
}

async function undo(db: Db, ws: string, day: Day, kind: string, by: number): Promise<void> {
  await db.prepare("UPDATE usage SET count = count - ? WHERE workspace_id = ? AND day = ? AND kind = ?").bind(by, ws, day, kind).run();
}

/** The key a visitor's network is counted under today: a hash, never the address itself. Null when unknown (local dev). */
export async function networkKey(ip: string | undefined, day: Day): Promise<string | null> {
  if (!ip) return null;
  const hash = new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(`${day}|${ip}`)));
  return `net:${Array.from(hash.slice(0, 12), (b) => b.toString(16).padStart(2, "0")).join("")}`;
}

/** Count one new copy of the sample firm against the network; false when it has had today's share. */
export async function takeCopy(db: Db, net: string | null, day: Day): Promise<boolean> {
  if (!net) return true;
  if ((await bump(db, net, day, "copies", 1)) > COPIES_PER_NETWORK) {
    await undo(db, net, day, "copies", 1);
    return false;
  }
  return true;
}

/** Take one draft from today's budgets (workspace, network, site), or say why not. Imports are never limited. */
export async function takeAi(db: Db, ws: string, kind: AiKind, day: Day, net: string | null = null): Promise<{ ok: true } | { ok: false; message: string }> {
  if (kind === "import") return { ok: true };
  if ((await bump(db, ws, day, kind, 1)) > PER_WORKSPACE[kind]) {
    await undo(db, ws, day, kind, 1);
    return { ok: false, message: MESSAGES[kind] };
  }
  if (net && (await bump(db, net, day, kind, 1)) > PER_NETWORK[kind]) {
    await undo(db, net, day, kind, 1);
    await undo(db, ws, day, kind, 1);
    return { ok: false, message: NETWORK_MESSAGES[kind] };
  }
  if ((await bump(db, SITE, day, "calls", CALLS[kind])) > SITE_CALLS) {
    await undo(db, SITE, day, "calls", CALLS[kind]);
    if (net) await undo(db, net, day, kind, 1);
    await undo(db, ws, day, kind, 1);
    return { ok: false, message: SITE_MESSAGE };
  }
  return { ok: true };
}

export async function leftToday(db: Db, ws: string, day: Day): Promise<{ draftsLeft: number }> {
  const { results } = await db
    .prepare("SELECT kind, count FROM usage WHERE workspace_id = ? AND day = ?")
    .bind(ws, day)
    .all<{ kind: string; count: number }>();
  const used = (kind: AiKind) => results.find((r) => r.kind === kind)?.count ?? 0;
  return {
    draftsLeft: Math.max(0, PER_WORKSPACE.draft - used("draft")),
  };
}
