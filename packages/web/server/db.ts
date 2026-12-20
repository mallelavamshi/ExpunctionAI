/**
 * The part of Cloudflare's D1Database the app uses, so real D1 (on Workers) and the node:sqlite
 * stand-in (tests and seed scripts, see sqlite-d1.ts) both fit.
 */
export interface Stmt {
  bind(...values: unknown[]): Stmt;
  run(): Promise<{ meta: { changes: number } }>;
  all<T = Record<string, unknown>>(): Promise<{ results: T[] }>;
  first<T = Record<string, unknown>>(): Promise<T | null>;
}

export interface Db {
  prepare(sql: string): Stmt;
  batch(stmts: Stmt[]): Promise<unknown[]>;
}
