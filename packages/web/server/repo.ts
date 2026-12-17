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
import type { Store } from "./store.ts";

/** The sample firm every workspace starts from. */
export const BASE = "base";

/** Parts of Store that are maps; the row id is the map key. */
const MAPS = ["confirmations", "outreach", "portals", "explanations", "petitions"] as const;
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

const copyBase = (db: Db, ws: string): Stmt =>
  db.prepare("INSERT INTO records (workspace_id, kind, id, seq, json) SELECT ?, kind, id, seq, json FROM records WHERE workspace_id = ?").bind(ws, BASE);

/** The visitor's workspace, touched; or a new copy of BASE when there is none (or it is BASE). */
export async function ensureWorkspace(db: Db, id: string | undefined, now: string): Promise<{ id: string; created: boolean }> {
  if (id && id !== BASE) {
    const seen = await db.prepare("UPDATE workspaces SET last_seen = ? WHERE id = ?").bind(now, id).run();
    if (seen.meta.changes > 0) return { id, created: false };
  }
  const ws = newWorkspaceId();
  await db.batch([db.prepare("INSERT INTO workspaces (id, created_at, last_seen) VALUES (?, ?, ?)").bind(ws, now, now), copyBase(db, ws)]);
  return { id: ws, created: true };
}

/** Back to the sample firm: the workspace's records and cases go, BASE's records come back. Usage stays. */
export async function resetWorkspace(db: Db, ws: string, now: string): Promise<void> {
  if (ws === BASE) throw new Error("BASE can't be reset");
  await db.batch([
    db.prepare("DELETE FROM records WHERE workspace_id = ?").bind(ws),
    db.prepare("DELETE FROM cases WHERE workspace_id = ?").bind(ws),
    copyBase(db, ws),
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
    db.prepare("DELETE FROM workspaces WHERE id <> ? AND last_seen < ?").bind(BASE, cutoff),
  ])) as Changes[];
  return results.at(-1)?.meta.changes ?? 0;
}
