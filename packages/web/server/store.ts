/**
 * The app's own records: what the lawyer confirmed, what was drafted, sent, paid and filed.
 * Each request works on its workspace's Store, loaded from D1 before the handler runs and saved
 * once after it (server/api.ts, server/repo.ts). The request's Store, clock and bindings are held
 * in an AsyncLocalStorage, so handlers call load(), update() and now() without passing them around.
 *
 * "Sent" messages go to an in-app outbox and payments are in-app records: no email is sent and no
 * card is charged.
 */
import { AsyncLocalStorage } from "node:async_hooks";
import type { Confirmation, Day } from "@expunction/judge";
import type { AiEvent, CaseResult } from "@expunction/reader/core";
import type { Check } from "./checks.ts";
import { realClock, type Clock } from "./clock.ts";
import type { Directory } from "./directory.ts";
import type { Env } from "./env.ts";

/** A Nexus Auto call made by the web app, with what the code checks said about its answer. */
export type AppAiEvent = AiEvent & {
  id: string;
  at: string;
  caseId: string;
  /** Code checks run on the answer; empty when the answer is only data (an import). */
  checks: Check[];
  /** "used": passed every check. "retried": failed once, the second draft passed. "fallback": both failed, a fixed template was used. */
  outcome: "used" | "retried" | "fallback" | "dropped_some" | "failed";
  note?: string;
  /** Drafts the checks turned down, kept so the lawyer can see what was caught. */
  rejected?: { text: string; failed: string[] }[];
};

export type Draft = { subject: string; body: string };

export type Outreach = {
  caseId: string;
  draft: Draft;
  checks: Check[];
  source: "ai" | "edited" | "template";
  /** Why this is the template: today's AI budget was used up. */
  limited?: string;
  model?: string;
  draftedAt: string;
  approvedAt?: string;
  sentAt?: string;
  token?: string;
  /** How the email reached the client, and that channel's id for it. */
  deliveredVia?: "in_app" | "resend";
  deliveryId?: string;
  /** Reminders sent after the first email, with the same portal link. */
  reminders?: { at: string }[];
};

/** The firm's outreach emails, approved once: {{first_name}} and {{portal_link}} are filled per client. */
export type OutreachTemplate = { first: Draft; reminder: Draft; updatedAt?: string };

/** Firm-wide settings, one record each. */
export type Settings = { template?: OutreachTemplate };

export type Message = {
  id: string;
  at: string;
  caseId: string;
  direction: "out" | "in";
  channel: "email" | "portal";
  to?: string;
  subject: string;
  body: string;
  read?: boolean;
};

export type Portal = {
  token: string;
  caseId: string;
  createdAt: string;
  attempts: number;
  lockedAt?: string;
  openedAt?: string;
  verifiedAt?: string;
  saidYesAt?: string;
  paidAt?: string;
  /** The mailing address the client gave when they said yes; the court mails its order there. */
  address?: string;
  /** Set when the client confirms who they are; the portal page sends it back with each request. */
  session?: string;
};

export type Explanation = { caseId: string; text: string; checks: Check[]; source: "ai" | "template"; model?: string; at: string; remedy: string; status: string };

export type Payment = { id: string; caseId: string; amount: number; at: string; method: "in_app_checkout" | "stripe" | "check" | "cash" | "waived"; note: string };

export type CourtStatus = "draft" | "ready" | "filed" | "hearing_set" | "granted" | "denied";

export type PetitionIssue = { quote: string; problem: string; suggestion: string };

export type Petition = {
  id: string;
  caseId: string;
  chargeId: string;
  remedy: "expunction" | "nondisclosure";
  cite: string;
  /**
   * The official forms in the packet, in filing order ("crt-acr-101", "crt-acr-104#2" for a second
   * exhibit copy). Missing on petitions drafted before the forms: those get theirs from the case
   * data when opened (server/api.ts).
   */
  forms?: string[];
  /** The lawyer's changes to the forms, keyed "<form>/<field name>". */
  fields?: Record<string, string>;
  /** When the lawyer attested to checking the client's full criminal history (nondisclosure). */
  attestedAt?: string;
  /** A plain-text rendering of every filled value (server/forms/render.ts), regenerated on each change; what "ready" and the proofread read. */
  text: string;
  draftedAt: string;
  /** The proofread. `limited`: today's AI budget was used up, so only the code checks ran. */
  review?: { at: string; model: string; issues: PetitionIssue[]; dropped: number; droppedWhy?: { notInDraft: number; outdatedLaw: number; blanks: number; cleared?: number }; limited?: string };
  status: CourtStatus;
  history: { at: string; status: CourtStatus; note?: string; date?: string }[];
  hearingOn?: string;
  causeNumber?: string;
  /** After a grant: the firm's letter to each office (and background-check companies), keyed as letters.ts keys them. */
  notices?: Record<string, { sentOn?: string; confirmedOn?: string }>;
};

export type ImportJob = {
  id: string;
  folder: string;
  caseId: string;
  startedAt: string;
  finishedAt?: string;
  status: "running" | "done" | "failed";
  progress: string[];
  error?: string;
};

export type Store = {
  version: 1;
  confirmations: Record<string, Record<string, Confirmation>>;
  outreach: Record<string, Outreach>;
  messages: Message[];
  portals: Record<string, Portal>;
  explanations: Record<string, Explanation>;
  payments: Payment[];
  petitions: Record<string, Petition>;
  aiEvents: AppAiEvent[];
  imports: ImportJob[];
  directory: Directory;
  settings: Settings;
};

/** A workspace's cases, as listCases returns them. */
export type CaseRow = { result: CaseResult; source: string };

/** What one request works on. */
export type RequestContext = {
  ws: string;
  /** The visitor's network, hashed (see limits.ts networkKey); null when unknown. */
  net: string | null;
  store: Store;
  clock: Clock;
  env: Env;
  /** This workspace's cases, loaded on first use and kept for the request. */
  cases: () => Promise<CaseRow[]>;
  /** Settles once the middleware has saved the store, so background work starts from saved records. */
  saved: Promise<void>;
};

const current = new AsyncLocalStorage<RequestContext>();

export function runWithContext<T>(c: RequestContext, fn: () => T): T {
  return current.run(c, fn);
}

/** The request being handled. Throws outside one. */
export function ctx(): RequestContext {
  const c = current.getStore();
  if (!c) throw new Error("no request context: this runs only inside an API request");
  return c;
}

export function load(): Store {
  return ctx().store;
}

/** Change the request's store. The middleware saves it once the handler is done. */
export function update<T>(fn: (s: Store) => T): T {
  return fn(ctx().store);
}

/** The request's time; outside a request, the real time. */
export const now = (): string => (current.getStore()?.clock ?? realClock).now();
/** The request's day in America/Chicago; outside a request, today's. */
export const today = (): Day => (current.getStore()?.clock ?? realClock).today();
export { newId } from "./ids.ts";
