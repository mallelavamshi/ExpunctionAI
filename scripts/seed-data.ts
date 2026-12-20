/**
 * What `pnpm seed` loads into D1 and R2, built from the files under seed/ and fixtures/.
 * The SQL comes from the app's own writers (saveStore, putCase) run against a database that only
 * records the statements, so seeded rows are exactly the rows the app itself would write.
 */
import { createHash } from "node:crypto";
import { existsSync, readFileSync, readdirSync, statSync } from "node:fs";
import { join } from "node:path";
import type { CaseResult } from "../packages/reader/src/core.ts";
import type { Db, Stmt } from "../packages/web/server/db.ts";
import { emptyDirectory, type Directory } from "../packages/web/server/directory.ts";
import { BASE, putCase, saveStore, seedStampSql } from "../packages/web/server/repo.ts";
import type { Store } from "../packages/web/server/store.ts";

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

function literal(v: unknown): string {
  if (v === null || v === undefined) return "NULL";
  if (typeof v === "number") return String(v);
  return `'${String(v).replace(/'/g, "''")}'`;
}

/** A Db that runs nothing: every statement it is asked to run is written down as plain SQL. */
function recorder(): { db: Db; statements: string[] } {
  const statements: string[] = [];
  const stmt = (sql: string, args: unknown[] = []): Stmt & { sql: () => string } => {
    const text = () => {
      let i = 0;
      return sql.replace(/\?/g, () => literal(args[i++])).replace(/\s+/g, " ").trim();
    };
    const self = {
      bind: (...a: unknown[]) => stmt(sql, a),
      run: async () => {
        statements.push(text());
        return { meta: { changes: 1 } };
      },
      first: async () => null,
      all: async () => ({ results: [] }),
      sql: text,
    };
    return self as unknown as Stmt & { sql: () => string };
  };
  const db = {
    prepare: (sql: string) => stmt(sql),
    batch: async (list: Stmt[]) => {
      for (const s of list) statements.push((s as unknown as { sql: () => string }).sql());
      return list.map(() => ({ meta: { changes: 1 } }));
    },
  } as unknown as Db;
  return { db, statements };
}

const readJson = <T>(p: string): T => JSON.parse(readFileSync(p, "utf8")) as T;

/**
 * SQL that replaces the sample firm (workspace BASE): its cases from seed/cases, its records from
 * seed/firm.json, its directory from seed/directory.json. Visitors' workspaces are not touched.
 * The tables come from the migrations, applied first by wrangler.
 */
export async function buildSeedSql(seedDir: string, opts: { firm?: boolean } = {}): Promise<string[]> {
  const { db, statements } = recorder();
  statements.push(`DELETE FROM records WHERE workspace_id = ${literal(BASE)}`, `DELETE FROM cases WHERE workspace_id = ${literal(BASE)}`);

  const casesDir = join(seedDir, "cases");
  const cases = existsSync(casesDir) ? readdirSync(casesDir).filter((f) => f.endsWith(".json")).sort() : [];
  const pending: Promise<unknown>[] = cases.map((f) => putCase(db, BASE, readJson<CaseResult>(join(casesDir, f)), "cases"));

  // `firm: false` starts the firm with no history: scripts/story.ts writes that history.
  const firmFile = join(seedDir, "firm.json");
  const store: Store = { ...emptyStore(), ...(opts.firm !== false && existsSync(firmFile) ? readJson<Partial<Store>>(firmFile) : {}) };
  if (existsSync(join(seedDir, "directory.json"))) store.directory = readJson<Directory>(join(seedDir, "directory.json"));
  pending.push(saveStore(db, BASE, emptyStore(), store));

  await Promise.all(pending);
  // Last, the stamp: visitors' copies made from different contents are refreshed on their next visit.
  statements.push(seedStampSql(createHash("sha256").update(statements.join("\n")).digest("hex")));
  return statements;
}

export type SeedObject = { key: string; file?: string; body?: string };

const pdfsIn = (dir: string) => readdirSync(dir).filter((f) => f.toLowerCase().endsWith(".pdf")).sort();
const foldersIn = (dir: string) => (existsSync(dir) ? readdirSync(dir).filter((f) => statSync(join(dir, f)).isDirectory()).sort() : []);

/**
 * R2 objects: every client's PDFs (pdf/<id>/<file>), the prepared pages of clients waiting to be
 * read (pages/<id>/...), pages/index.json listing those folders for the Import page, and the
 * fillable court forms the petitions are filled into (forms/<id>.pdf, built by `pnpm forms` into
 * forms/ready/).
 */
export function seedObjects(seedDir: string, fixturesDir: string, formsDir = join(seedDir, "..", "forms", "ready")): SeedObject[] {
  const out: SeedObject[] = [];
  if (existsSync(formsDir)) for (const f of pdfsIn(formsDir)) out.push({ key: `forms/${f}`, file: join(formsDir, f) });
  for (const group of ["cases", "inbox"]) {
    for (const id of foldersIn(join(fixturesDir, group))) {
      for (const f of pdfsIn(join(fixturesDir, group, id))) out.push({ key: `pdf/${id}/${f}`, file: join(fixturesDir, group, id, f) });
    }
  }
  const folders: { caseId: string; files: string[] }[] = [];
  for (const id of foldersIn(join(seedDir, "pages"))) {
    const dir = join(seedDir, "pages", id);
    for (const f of readdirSync(dir).sort()) out.push({ key: `pages/${id}/${f}`, file: join(dir, f) });
    folders.push({ caseId: id, files: readJson<{ files: string[] }>(join(dir, "manifest.json")).files });
  }
  out.push({ key: "pages/index.json", body: JSON.stringify({ folders }) });
  return out;
}
