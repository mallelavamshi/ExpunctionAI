/** The API test harness: an in-memory D1 and R2 holding three sample-firm clients, and a cookie-keeping browser. */
import { readdirSync, readFileSync } from "node:fs";
import { join, resolve } from "node:path";
import type { CaseResult } from "@expunction/reader/core";
import { createApp, type CheckResponse } from "../server/api.ts";
import type { Env, R2Like } from "../server/env.ts";
import { BASE, putCase } from "../server/repo.ts";
import { openSqliteD1 } from "../server/sqlite-d1.ts";

export const REPO = resolve(import.meta.dirname, "../../..");

/** Judged as of this day, so "waiting" stays waiting whatever day the tests run. */
export const AS_OF = "2026-12-17";

/** One client of each kind, from the sample firm: see fixtures/truth/<id>.json expectedResult. */
export const BASE_CASES = { "bhatt-anish": "eligible", "pacheco-veronica": "waiting", "grissom-tara": "not_eligible" } as const;
export const WITH_PDFS = "bhatt-anish";

export function memR2(): R2Like {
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

export async function setup(extra: Partial<Env> = {}) {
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

export type Setup = Awaited<ReturnType<typeof setup>>;

/** A browser: keeps the xws cookie between requests. */
export function browser(t: Setup) {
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

/** The lawyer waives the fee, which is what lets a petition be drafted without a portal payment. */
export async function waive(req: (path: string, init?: RequestInit & { json?: unknown }) => Promise<Response>, caseId: string): Promise<void> {
  const r = await req("/api/payments", { json: { caseId, method: "waived" } });
  if (r.status !== 200) throw new Error(`waiving the fee for ${caseId}: ${r.status} ${await r.text()}`);
}
