import type { CheckResponse } from "../server/api.ts";

export type { CaseView, CheckResponse, Firm, KeyedFact, LetterView, Lead, PacketField, PacketFields, Stage } from "../server/api.ts";
export type { AppAiEvent, CourtStatus, ImportJob, Message, Outreach, Payment, Petition, PetitionIssue } from "../server/store.ts";
export type { Check } from "../server/checks.ts";
import type { Check } from "../server/checks.ts";
import type { Draft } from "../server/store.ts";

/** The firm's two outreach emails as GET /api/outreach/template gives them, each with its checks. */
export type OutreachTemplateView = { first: Draft; reminder: Draft; updatedAt?: string; checks: { first: Check[]; reminder: Check[] } };
/** What POST /api/outreach/send says about each client. */
export type BulkResult = { results: { caseId: string; ok: boolean; error?: string }[] };
export type { AgencyAddress, Directory } from "../server/directory.ts";

/** The lawyer's answers, by case id and then fact key. Saved on the server (data/store.json). */
export type Confirmations = CheckResponse["cases"][number]["confirmations"] extends infer C ? Record<string, C> : never;

/** Call the API; a failed call throws with the server's own message. */
export async function call<T>(method: "GET" | "POST" | "PUT", url: string, body?: unknown, headers: Record<string, string> = {}): Promise<T> {
  const res = await fetch(url, {
    method,
    headers: { ...(body !== undefined ? { "Content-Type": "application/json" } : {}), ...headers },
    ...(body !== undefined ? { body: JSON.stringify(body) } : {}),
  });
  const json = (await res.json().catch(() => ({}))) as { error?: string };
  if (!res.ok) throw new Error(json.error ?? `HTTP ${res.status}`);
  return json as T;
}

export const runCheck = (asOf: string | null) => call<CheckResponse>("POST", "/api/check", asOf ? { asOf } : {});

/** A case's source file: a PDF opens at the page; an uploaded photo or scan (one page) opens as the image. */
export const fileUrl = (caseId: string, file: string, page?: number) =>
  `/api/files/${encodeURIComponent(caseId)}/${encodeURIComponent(file)}${page && !/\.(jpe?g|png)$/i.test(file) ? `#page=${page}` : ""}`;
