/**
 * The app's own records: what the lawyer confirmed, what was drafted, sent, paid and filed.
 * One JSON file (data/store.json, gitignored), written whole after every change. That is enough
 * for a one-firm demo; a real deployment would use a database with the same shapes.
 *
 * Nothing here leaves the machine. "Sent" messages go to a demo outbox and payments are demo
 * records: no email is sent and no card is charged.
 */
import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import type { Confirmation } from "@expunction/judge";
import type { AiEvent } from "@expunction/reader";
import type { Check } from "./checks.ts";
import { emptyDirectory, type Directory } from "./directory.ts";

const REPO = resolve(import.meta.dirname, "../../..");
export const DATA_FILE = resolve(process.env.EXPUNCTION_DATA ?? join(REPO, "data", "store.json"));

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
  model?: string;
  draftedAt: string;
  approvedAt?: string;
  sentAt?: string;
  token?: string;
};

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
  /** Set when the client confirms who they are; the portal page sends it back with each request. */
  session?: string;
};

export type Explanation = { caseId: string; text: string; checks: Check[]; source: "ai" | "template"; model?: string; at: string; remedy: string; status: string };

export type Payment = { id: string; caseId: string; amount: number; at: string; method: "demo"; note: string };

export type CourtStatus = "draft" | "ready" | "filed" | "hearing_set" | "granted" | "denied";

export type PetitionIssue = { quote: string; problem: string; suggestion: string };

export type Petition = {
  id: string;
  caseId: string;
  chargeId: string;
  remedy: "expunction" | "nondisclosure";
  cite: string;
  text: string;
  draftedAt: string;
  review?: { at: string; model: string; issues: PetitionIssue[]; dropped: number; droppedWhy?: { notInDraft: number; outdatedLaw: number; blanks: number } };
  status: CourtStatus;
  history: { at: string; status: CourtStatus; note?: string; date?: string }[];
  hearingOn?: string;
  causeNumber?: string;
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
};

const empty = (): Store => ({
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
});

let cache: Store | null = null;

export function load(): Store {
  if (cache) return cache;
  cache = existsSync(DATA_FILE) ? { ...empty(), ...(JSON.parse(readFileSync(DATA_FILE, "utf8")) as Partial<Store>) } : empty();
  return cache;
}

function save(s: Store) {
  mkdirSync(dirname(DATA_FILE), { recursive: true });
  const tmp = `${DATA_FILE}.tmp`;
  writeFileSync(tmp, JSON.stringify(s, null, 2));
  renameSync(tmp, DATA_FILE);
}

/** Change the store and write it. The one way to change anything. */
export function update<T>(fn: (s: Store) => T): T {
  const s = load();
  const out = fn(s);
  save(s);
  return out;
}

/** For tests: start from an empty store (or a given one) without touching the disk file. */
export function resetForTest(s: Store = empty()) {
  cache = s;
}

export const now = () => new Date().toISOString();
export const newId = (prefix: string) => `${prefix}_${Date.now().toString(36)}${Math.random().toString(36).slice(2, 8)}`;
