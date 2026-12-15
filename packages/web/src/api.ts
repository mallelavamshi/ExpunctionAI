import type { Confirmation } from "@expunction/judge";
import type { CheckResponse } from "../server/api.ts";

export type { CaseView, CheckResponse, KeyedFact } from "../server/api.ts";

/** The lawyer's answers, by case id and then fact key. Held in the page only: nothing is saved. */
export type Confirmations = Record<string, Record<string, Confirmation>>;

export async function runCheck(asOf: string | null, confirmations: Confirmations): Promise<CheckResponse> {
  const res = await fetch("/api/check", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ ...(asOf ? { asOf } : {}), confirmations }),
  });
  if (!res.ok) throw new Error(`The check failed (HTTP ${res.status})`);
  return (await res.json()) as CheckResponse;
}

export const fileUrl = (caseId: string, file: string, page?: number) =>
  `/api/files/${encodeURIComponent(caseId)}/${encodeURIComponent(file)}${page ? `#page=${page}` : ""}`;
