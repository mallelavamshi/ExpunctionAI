/**
 * Daily AI budgets, counted in the usage table by day in America/Chicago.
 * Per workspace: 3 imports and 20 drafts (outreach, client explanations and petition proofreads).
 * For the whole site: 400 Nexus calls, kept under workspace "*"; an import costs 12, a draft 2.
 * Each count is checked and raised in one statement, so two requests at once can't both take the last one.
 */
import type { Day } from "@expunction/judge";
import type { Db } from "./db.ts";

export type AiKind = "import" | "draft";

const PER_WORKSPACE: Record<AiKind, number> = { import: 3, draft: 20 };
const SITE = "*";
const SITE_CALLS = 400;
const CALLS: Record<AiKind, number> = { import: 12, draft: 2 };

const RESET = "reset at midnight US Central time.";
const MESSAGES: Record<AiKind, string> = {
  import: `Today's ${PER_WORKSPACE.import} imports for this workspace are used. They ${RESET}`,
  draft: `Today's ${PER_WORKSPACE.draft} AI drafts for this workspace are used. They ${RESET}`,
};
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

/** Take one import or draft from today's budgets, or say why not. */
export async function takeAi(db: Db, ws: string, kind: AiKind, day: Day): Promise<{ ok: true } | { ok: false; message: string }> {
  if ((await bump(db, ws, day, kind, 1)) > PER_WORKSPACE[kind]) {
    await undo(db, ws, day, kind, 1);
    return { ok: false, message: MESSAGES[kind] };
  }
  if ((await bump(db, SITE, day, "calls", CALLS[kind])) > SITE_CALLS) {
    await undo(db, SITE, day, "calls", CALLS[kind]);
    await undo(db, ws, day, kind, 1);
    return { ok: false, message: SITE_MESSAGE };
  }
  return { ok: true };
}

export async function leftToday(db: Db, ws: string, day: Day): Promise<{ importsLeft: number; draftsLeft: number }> {
  const { results } = await db
    .prepare("SELECT kind, count FROM usage WHERE workspace_id = ? AND day = ?")
    .bind(ws, day)
    .all<{ kind: string; count: number }>();
  const used = (kind: AiKind) => results.find((r) => r.kind === kind)?.count ?? 0;
  return {
    importsLeft: Math.max(0, PER_WORKSPACE.import - used("import")),
    draftsLeft: Math.max(0, PER_WORKSPACE.draft - used("draft")),
  };
}
