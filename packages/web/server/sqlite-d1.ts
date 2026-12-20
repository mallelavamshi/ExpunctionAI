/**
 * A D1 stand-in on node:sqlite, for tests and seed scripts. Node only: the Worker uses real D1.
 * A new database gets every migrations/*.sql file applied in name order.
 */
import { readdirSync, readFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { DatabaseSync, type SQLInputValue } from "node:sqlite";
import type { Db, Stmt } from "./db.ts";

const MIGRATIONS = resolve(import.meta.dirname, "../migrations");

class SqliteStmt implements Stmt {
  constructor(
    private readonly db: DatabaseSync,
    private readonly sql: string,
    private readonly values: SQLInputValue[] = [],
  ) {}

  bind(...values: unknown[]): Stmt {
    return new SqliteStmt(this.db, this.sql, values as SQLInputValue[]);
  }

  runSync(): { meta: { changes: number } } {
    const r = this.db.prepare(this.sql).run(...this.values);
    return { meta: { changes: Number(r.changes) } };
  }

  async run() {
    return this.runSync();
  }

  async all<T = Record<string, unknown>>() {
    return { results: this.db.prepare(this.sql).all(...this.values) as T[] };
  }

  async first<T = Record<string, unknown>>() {
    return (this.db.prepare(this.sql).get(...this.values) as T | undefined) ?? null;
  }
}

export function openSqliteD1(file: string | ":memory:"): Db {
  const db = new DatabaseSync(file);
  const hasSchema = db.prepare("SELECT 1 FROM sqlite_master WHERE type = 'table' AND name = 'workspaces'").get();
  if (!hasSchema) {
    for (const name of readdirSync(MIGRATIONS).filter((f) => f.endsWith(".sql")).sort()) {
      db.exec(readFileSync(join(MIGRATIONS, name), "utf8"));
    }
  }
  return {
    prepare: (sql) => new SqliteStmt(db, sql),
    // Synchronous inside, so no other statement can run between BEGIN and COMMIT.
    async batch(stmts) {
      db.exec("BEGIN");
      try {
        const results = stmts.map((s) => (s as SqliteStmt).runSync());
        db.exec("COMMIT");
        return results;
      } catch (err) {
        db.exec("ROLLBACK");
        throw err;
      }
    },
  };
}
