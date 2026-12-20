/**
 * The firm's records in D1, one private copy ("workspace") per visitor. Every workspace starts as a
 * copy of BASE, the sample firm. A Store is kept as one `records` row per record, so a save writes
 * only the records that changed and two saves from the same starting point don't undo each other.
 *
 * Runs on Workers: no node: imports here.
 */
import type { CaseResult } from "@expunction/reader/core";
import type { Db, Stmt } from "./db.ts";
import { emptyDirectory } from "./directory.ts";
import { newId } from "./ids.ts";
import type { Store } from "./store.ts";

/** The sample firm every workspace starts from. */
export const BASE = "base";

/** Parts of Store that are maps; the row id is the map key. */
const MAPS = ["confirmations", "outreach", "portals", "explanations", "petitions", "settings"] as const;
/** Parts of Store that are arrays; the row id is the record's id, the order is kept by seq. */
const LISTS = ["messages", "payments", "aiEvents", "imports"] as const;
const DIRECTORY = "directory";

type Changes = { meta: { changes: number } };

/** Every record of a store as kind → (id → JSON). */
function rowsOf(s: Store): Map<string, Map<string, string>> {
  const out = new Map<string, Map<string, string>>();
  for (const kind of MAPS) out.set(kind, new Map(Object.entries(s[kind]).map(([id, r]) => [id, JSON.stringify(r)])));
  for (const kind of LISTS) out.set(kind, new Map((s[kind] as { id: string }[]).map((r) => [r.id, JSON.stringify(r)])));
  out.set(DIRECTORY, new Map([[DIRECTORY, JSON.stringify(s.directory)]]));
  return out;
}

function newWorkspaceId(): string {
  return Array.from(crypto.getRandomValues(new Uint32Array(24)), (n) => (n % 36).toString(36)).join("");
}

/**
 * BASE's records, copied into `ws`. Each of the sample firm's private links gets a fresh token in
 * the copy (the portal, the outreach that sent it and the email that carries it), so a copy's links
 * are its own: unguessable from the public seed, and found from a phone with no cookie.
 */
async function copyBase(db: Db, ws: string): Promise<Stmt[]> {
  const copy = db.prepare("INSERT INTO records (workspace_id, kind, id, seq, json) SELECT ?, kind, id, seq, json FROM records WHERE workspace_id = ?").bind(ws, BASE);
  const { results: portals } = await db.prepare("SELECT id FROM records WHERE workspace_id = ? AND kind = 'portals'").bind(BASE).all<{ id: string }>();
  if (portals.length === 0) return [copy];
  const fresh = new Map(portals.map((r) => [r.id, newId("p")]));
  const swap = (s: string) => {
    for (const [old, token] of fresh) s = s.split(old).join(token);
    return s;
  };
  const { results } = await db.prepare("SELECT kind, id, json FROM records WHERE workspace_id = ?").bind(BASE).all<{ kind: string; id: string; json: string }>();
  const rewrites = results
    .filter((r) => swap(r.id) !== r.id || swap(r.json) !== r.json)
    .map((r) => db.prepare("UPDATE records SET id = ?, json = ? WHERE workspace_id = ? AND kind = ? AND id = ?").bind(swap(r.id), swap(r.json), ws, r.kind, r.id));
  return [copy, ...rewrites];
}

/**
 * The sample firm's stamp: a fingerprint of what was last seeded, kept as a record the Store never
 * loads. A visitor's copy carries the stamp of the sample firm it was copied from.
 */
const STAMP = { kind: "meta", id: "seed" } as const;

/** SQL that sets the sample firm's stamp (the seed script writes it last). */
export function seedStampSql(digest: string): string {
  const json = JSON.stringify({ digest }).replaceAll("'", "''");
  return `INSERT INTO records (workspace_id, kind, id, seq, json) VALUES ('${BASE}', '${STAMP.kind}', '${STAMP.id}', 0, '${json}') ON CONFLICT (workspace_id, kind, id) DO UPDATE SET json = excluded.json`;
}

/** False when the sample firm was seeded with new contents after `ws` was copied from it. */
export async function copyIsCurrent(db: Db, ws: string): Promise<boolean> {
  const { results } = await db
    .prepare("SELECT workspace_id AS ws, json FROM records WHERE kind = ? AND id = ? AND workspace_id IN (?, ?)")
    .bind(STAMP.kind, STAMP.id, ws, BASE)
    .all<{ ws: string; json: string }>();
  const base = results.find((r) => r.ws === BASE);
  return !base || results.some((r) => r.ws === ws && r.json === base.json);
}

/** True, and marked as seen now, when `id` is a live visitor workspace. */
export async function touchWorkspace(db: Db, id: string | undefined, now: string): Promise<boolean> {
  if (!id || id === BASE) return false;
  const seen = await db.prepare("UPDATE workspaces SET last_seen = ? WHERE id = ?").bind(now, id).run();
  return seen.meta.changes > 0;
}

/** A new visitor workspace: a fresh copy of the sample firm. */
export async function createWorkspace(db: Db, now: string): Promise<string> {
  const ws = newWorkspaceId();
  await db.batch([db.prepare("INSERT INTO workspaces (id, created_at, last_seen) VALUES (?, ?, ?)").bind(ws, now, now), ...(await copyBase(db, ws))]);
  return ws;
}

/**
 * Count one identity check against a portal, in one statement, and return the new count. Checks
 * sent at the same moment each get their own number, so none can slip past the lockout.
 */
export async function countPortalTry(db: Db, ws: string, token: string): Promise<number> {
  const row = await db
    .prepare(
      `UPDATE records SET json = json_set(json, '$.attempts', COALESCE(json_extract(json, '$.attempts'), 0) + 1)
       WHERE workspace_id = ? AND kind = 'portals' AND id = ?
       RETURNING json_extract(json, '$.attempts') AS n`,
    )
    .bind(ws, token)
    .first<{ n: number }>();
  return row?.n ?? Number.MAX_SAFE_INTEGER;
}

/** Lock a portal, once. */
export async function lockPortal(db: Db, ws: string, token: string, at: string): Promise<void> {
  await db
    .prepare("UPDATE records SET json = json_set(json, '$.lockedAt', ?) WHERE workspace_id = ? AND kind = 'portals' AND id = ? AND json_extract(json, '$.lockedAt') IS NULL")
    .bind(at, ws, token)
    .run();
}

/** Back to the sample firm: the workspace's records and cases go, BASE's records come back. Usage stays. */
export async function resetWorkspace(db: Db, ws: string, now: string): Promise<void> {
  if (ws === BASE) throw new Error("BASE can't be reset");
  await db.batch([
    db.prepare("DELETE FROM records WHERE workspace_id = ?").bind(ws),
    db.prepare("DELETE FROM cases WHERE workspace_id = ?").bind(ws),
    ...(await copyBase(db, ws)),
    db.prepare("UPDATE workspaces SET last_seen = ? WHERE id = ?").bind(now, ws),
  ]);
}

export async function loadStore(db: Db, ws: string): Promise<Store> {
  const s: Store = {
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
  };
  const { results } = await db
    .prepare("SELECT kind, id, json FROM records WHERE workspace_id = ? ORDER BY seq, id")
    .bind(ws)
    .all<{ kind: string; id: string; json: string }>();
  for (const row of results) {
    const value: unknown = JSON.parse(row.json);
    if (row.kind === DIRECTORY) s.directory = value as Store["directory"];
    else if ((MAPS as readonly string[]).includes(row.kind)) (s[row.kind as (typeof MAPS)[number]] as Record<string, unknown>)[row.id] = value;
    else if ((LISTS as readonly string[]).includes(row.kind)) (s[row.kind as (typeof LISTS)[number]] as unknown[]).push(value);
  }
  return s;
}

/**
 * Write what changed between `before` and `after`, in one batch. A new record gets seq one past the
 * kind's highest, worked out inside the INSERT so two saves adding records at once both get their own.
 * Returns the number of rows written.
 */
export async function saveStore(db: Db, ws: string, before: Store, after: Store): Promise<number> {
  const old = rowsOf(before);
  const stmts: Stmt[] = [];
  for (const [kind, rows] of rowsOf(after)) {
    const was = old.get(kind) ?? new Map<string, string>();
    for (const [id, json] of rows) {
      if (was.get(id) === json) continue;
      stmts.push(
        db
          .prepare(
            `INSERT INTO records (workspace_id, kind, id, seq, json)
             SELECT ?, ?, ?, COALESCE(MAX(seq), 0) + 1, ? FROM records WHERE workspace_id = ? AND kind = ?
             ON CONFLICT (workspace_id, kind, id) DO UPDATE SET json = excluded.json`,
          )
          .bind(ws, kind, id, json, ws, kind),
      );
    }
    for (const id of was.keys()) {
      if (!rows.has(id)) stmts.push(db.prepare("DELETE FROM records WHERE workspace_id = ? AND kind = ? AND id = ?").bind(ws, kind, id));
    }
  }
  if (stmts.length === 0) return 0;
  const results = (await db.batch(stmts)) as Changes[];
  return results.reduce((n, r) => n + (r.meta?.changes ?? 0), 0);
}

/**
 * The workspace a portal link belongs to. `ws` when it has the token; otherwise the workspace that
 * minted it (a client on a phone has no cookie). A token BASE also has was not minted by a workspace,
 * so it is only found through `ws`. Never BASE.
 */
export async function findPortalWorkspace(db: Db, token: string, ws: string | undefined): Promise<string | null> {
  if (ws && ws !== BASE) {
    const own = await db.prepare("SELECT 1 AS ok FROM records WHERE workspace_id = ? AND kind = 'portals' AND id = ?").bind(ws, token).first();
    if (own) return ws;
  }
  const row = await db
    .prepare(
      `SELECT r.workspace_id AS ws FROM records r JOIN workspaces w ON w.id = r.workspace_id
       WHERE r.kind = 'portals' AND r.id = ? AND r.workspace_id <> ?
         AND NOT EXISTS (SELECT 1 FROM records b WHERE b.workspace_id = ? AND b.kind = 'portals' AND b.id = r.id)
       ORDER BY w.last_seen DESC LIMIT 1`,
    )
    .bind(token, BASE, BASE)
    .first<{ ws: string }>();
  return row?.ws ?? null;
}

/** BASE's cases plus the workspace's own; its own replace BASE's with the same id. */
export async function listCases(db: Db, ws: string): Promise<{ result: CaseResult; source: string }[]> {
  const { results } = await db
    .prepare(
      `SELECT json, source FROM cases
       WHERE workspace_id = ? OR (workspace_id = ? AND id NOT IN (SELECT id FROM cases WHERE workspace_id = ?))
       ORDER BY id`,
    )
    .bind(ws, BASE, ws)
    .all<{ json: string; source: string }>();
  return results.map((r) => ({ result: JSON.parse(r.json) as CaseResult, source: r.source }));
}

export async function putCase(db: Db, ws: string, result: CaseResult, source: string): Promise<void> {
  await db
    .prepare(
      `INSERT INTO cases (workspace_id, id, source, read_at, json) VALUES (?, ?, ?, ?, ?)
       ON CONFLICT (workspace_id, id) DO UPDATE SET source = excluded.source, read_at = excluded.read_at, json = excluded.json`,
    )
    .bind(ws, result.caseId, source, result.readAt, JSON.stringify(result))
    .run();
}

/** Delete workspaces not seen for `maxAgeMs`, with everything they own. Never BASE. Returns how many went. */
export async function deleteStale(db: Db, nowMs: number, maxAgeMs: number): Promise<number> {
  const cutoff = new Date(nowMs - maxAgeMs).toISOString();
  const stale = "SELECT id FROM workspaces WHERE id <> ? AND last_seen < ?";
  const results = (await db.batch([
    ...["records", "cases", "usage"].map((table) => db.prepare(`DELETE FROM ${table} WHERE workspace_id IN (${stale})`).bind(BASE, cutoff)),
    // Per-network counters (see limits.ts) belong to no workspace; drop the days that are over.
    db.prepare("DELETE FROM usage WHERE workspace_id LIKE 'net:%' AND day < ?").bind(cutoff.slice(0, 10)),
    db.prepare("DELETE FROM workspaces WHERE id <> ? AND last_seen < ?").bind(BASE, cutoff),
  ])) as Changes[];
  return results.at(-1)?.meta.changes ?? 0;
}
