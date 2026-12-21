/**
 * The web app's API, run as a Cloudflare Worker (server/worker.ts) on D1 and R2.
 * - Each visitor works in a private copy ("workspace") of the sample firm, picked by the xws cookie.
 *   One middleware loads the workspace's store, runs the handler with it (server/store.ts) and saves
 *   what changed.
 * - Cases: the case reader's results, kept in D1, judged by the eligibility rules. Judging is pure
 *   and makes no AI calls.
 * - Nexus Auto drafts emails and client explanations and proofreads petitions (server/ai.ts);
 *   code checks every draft before anyone sees it. Imports read prepared pages from R2: the
 *   sample folders' (pages/) or a client's papers the lawyer uploaded (server/uploads.ts).
 * Email and payments use built-in channels (the in-app mailbox and checkout) unless the Resend or
 * Stripe keys are set (server/channels/).
 */
import { Hono, type Context } from "hono";
import { getCookie, setCookie } from "hono/cookie";
import { addDays, isDay, judgeCase, keyFacts, NOTICE, type Day } from "@expunction/judge";
import type { CaseJudgment, Confirmation, Finding } from "@expunction/judge";
import { loadPreparedPages, readPages, type CaseResult, type Fact, type PageManifest } from "@expunction/reader/core";
import { DEFAULT_TEMPLATE, explainForClient, fillTemplate, FIRM, reviewPetition } from "./ai.ts";
import { MAX_REMINDERS } from "./followup.ts";
import { emailTransport } from "./channels/email.ts";
import { stripeCheckout, verifyStripeSignature } from "./channels/payments.ts";
import { clockFrom } from "./clock.ts";
import { agencyKey, type Directory } from "./directory.ts";
import type { Env } from "./env.ts";
import { identityFrom } from "./identity.ts";
import { CHECK_NAMES, checkOutreach, forbiddenFromFacts, type Check } from "./checks.ts";
import { leftToday, networkKey, takeAi, takeCopy, TOO_MANY_COPIES } from "./limits.ts";
import { formTitle } from "./forms/catalog.ts";
import { filingData, type FilingData, type FilingInput } from "./forms/data.ts";
import type { ResolvedField } from "./forms/fields.ts";
import { packetDocuments } from "./forms/forms.ts";
import { afterOrderLetters, coverLetterTitle, grantedOn, type Letter } from "./forms/letters.ts";
import { ATTEST_BLANK, ATTESTATION, blanksBlockingReady, findCharge, petitionPacket, withAttestation, withCauseNumber, type PetitionPacket, type PetitionState } from "./petition.ts";
import { BASE, copyIsCurrent, countPortalTry, createWorkspace, findPortalWorkspace, listCases, loadStore, lockPortal, putCase, resetWorkspace, saveStore, touchWorkspace } from "./repo.ts";
import { isRefusal, keyRefused, noteRefused, READING_OFF, readerStatus } from "./reader-status.ts";
import { CONTENT_TYPE, kindOfName } from "./upload-rules.ts";
import { caseFileDir, caseIdFor, MAX_UPLOAD_BYTES, parseUpload, storeUpload, uploadDir } from "./uploads.ts";
import {
  ctx,
  load,
  newId,
  now,
  runWithContext,
  today,
  update,
  type AppAiEvent,
  type CaseRow,
  type CourtStatus,
  type Draft,
  type Explanation,
  type ImportJob,
  type Message,
  type Outreach,
  type OutreachTemplate,
  type Payment,
  type Petition,
  type Portal,
  type Store,
} from "./store.ts";

/** The cookie that names the visitor's workspace. */
const WORKSPACE_COOKIE = "xws";
const BAD_PORTAL_LINK = "This link isn't valid. Please call the office.";
const STRIPE_WEBHOOK = "/api/stripe/webhook";

export const FLAT_FEE = 1500;
const MAX_PORTAL_TRIES = 5;
/** Stripe takes payments only with both keys: without the webhook secret its confirmations couldn't be checked, so none would be recorded. */
const stripeOn = (env: Env) => !!env.STRIPE_SECRET_KEY && !!env.STRIPE_WEBHOOK_SECRET;
const NO_WORKSPACE = "This copy of the sample firm has closed (copies close after a day unused). Reload the page to open a fresh one.";

const CASE_ID = /^[a-z0-9][a-z0-9-]{0,63}$/;
/** A case file the reader read: a PDF, or a photo or scan. */
const CASE_FILE = /^\w[\w.-]{0,127}\.(pdf|jpe?g|png)$/i;
const TOKEN = /^[a-z0-9_]{8,64}$/;

export type KeyedFact = Fact & { key: string };
export type Stage = "new" | "drafted" | "contacted" | "opened" | "verified" | "said_yes" | "paid" | "drafting" | "filed" | "hearing_set" | "granted" | "denied";
export type Lead = {
  stage: Stage;
  firstName: string;
  lastName: string;
  email: string;
  /** Outreach is allowed only once the best result is eligible or waiting. */
  canContact: boolean;
  outreach?: Outreach;
  portal?: Omit<Portal, "session">;
  payment?: Payment;
  petitions: Petition[];
};
export type CaseView = Omit<CaseResult, "facts"> & {
  facts: KeyedFact[];
  judgment: CaseJudgment;
  lead: Lead;
  /** The lawyer's saved answers about this case's facts, by fact key. */
  confirmations: Record<string, Confirmation>;
  source: "cases" | "inbox";
};
export type Firm = {
  messages: Message[];
  payments: Payment[];
  aiEvents: AppAiEvent[];
  imports: ImportJob[];
  /** Whether new files can be read: the reading key is set. */
  readerReady: boolean;
  /** True on the public site. */
  hosted: boolean;
  /** What this workspace has left of today's AI budget. */
  limits: { importsLeft: number; draftsLeft: number };
  /** "base" only for the sample firm itself (seeding); a visitor's copy is "private". */
  workspace: "base" | "private";
  /** This browser works in its own copy of the sample firm, which it can start over (Firm settings). */
  visitorCopy: boolean;
  fee: number;
  firm: typeof FIRM;
  directory: Directory;
  /** Which channel email and payments use: built in, or the provider whose keys are set. */
  channels: { email: "in_app" | "resend"; payments: "in_app" | "stripe" };
};
export type CheckRequest = { asOf?: string };
export type CheckResponse = { asOf: string; today: string; notice: string; judgedInMs: number; cases: CaseView[]; firm: Firm };
export type PublicStats = {
  firm: { name: string; city: string };
  /** The day these numbers are judged as of (the firm's day, in Houston). */
  asOf: Day;
  clients: number;
  eligibleNow: number;
  waiting: number;
  /** The days waiting clients become eligible within the next 90 days, soonest first. Days only: the page is public. */
  upcoming: Day[];
  /** Client folders in Import the firm hasn't read yet. */
  unread: number;
  contacted: number;
  saidYes: number;
  paid: number;
  filed: number;
  granted: number;
  feesCollected: number;
  /** Every AI step on record: the calls that read each client's file, plus the firm's drafts, explanations and proofreads. */
  ai: { steps: number; models: { model: string; calls: number }[]; medianReadSeconds: number | null };
};

// ---------- cases ----------

async function readResult(caseId: string): Promise<CaseResult | null> {
  return (await ctx().cases()).find((r) => r.result.caseId === caseId)?.result ?? null;
}

async function readResults(): Promise<CaseRow[]> {
  return ctx().cases();
}

function judge(result: CaseResult, asOf: string): CaseJudgment {
  return judgeCase(result, { asOf, confirmations: load().confirmations[result.caseId] ?? {} });
}

export function nameParts(name: string | null): { first: string; last: string } {
  if (!name) return { first: "there", last: "" };
  const cap = (s: string) => s.toLowerCase().replace(/\b([a-z])/g, (m) => m.toUpperCase());
  const [a, b] = name.includes(",") ? name.split(",").map((s) => s.trim()) : [null, null];
  const parts = a && b ? [...b.split(/\s+/), ...a.split(/\s+/)] : name.trim().split(/\s+/);
  return { first: cap(parts[0] ?? "there"), last: cap(parts[parts.length - 1] ?? "") };
}

function stageOf(caseId: string): Stage {
  const s = load();
  const petitions = Object.values(s.petitions).filter((p) => p.caseId === caseId);
  const court = (st: CourtStatus) => petitions.some((p) => p.status === st);
  if (court("granted")) return "granted";
  if (court("denied")) return "denied";
  if (court("hearing_set")) return "hearing_set";
  if (court("filed")) return "filed";
  if (petitions.length) return "drafting";
  const portal = Object.values(s.portals).find((p) => p.caseId === caseId);
  // A check, cash or a waiver recorded by the firm counts the same as a portal payment.
  if (portal?.paidAt || s.payments.some((p) => p.caseId === caseId)) return "paid";
  if (portal?.saidYesAt) return "said_yes";
  if (portal?.verifiedAt) return "verified";
  if (portal?.openedAt) return "opened";
  const o = s.outreach[caseId];
  if (o?.sentAt) return "contacted";
  if (o) return "drafted";
  return "new";
}

function leadOf(caseId: string, j: CaseJudgment): Lead {
  const s = load();
  const { first, last } = nameParts(j.person.name);
  const portal = Object.values(s.portals).find((p) => p.caseId === caseId);
  const { session: _hidden, ...portalView } = portal ?? ({} as Portal);
  return {
    stage: stageOf(caseId),
    firstName: first,
    lastName: last,
    // .test can never be a real domain, so a client address can't reach a real inbox.
    email: `${first}.${last}`.toLowerCase().replace(/[^a-z.]/g, "") + "@client-mail.test",
    canContact: j.best?.status === "eligible" || j.best?.status === "waiting",
    ...(s.outreach[caseId] ? { outreach: s.outreach[caseId] } : {}),
    ...(portal ? { portal: portalView } : {}),
    ...(s.payments.find((p) => p.caseId === caseId) ? { payment: s.payments.find((p) => p.caseId === caseId)! } : {}),
    petitions: Object.values(s.petitions).filter((p) => p.caseId === caseId),
  };
}

function view({ result, source }: CaseRow, asOf: string): CaseView {
  const judgment = judge(result, asOf);
  return {
    ...result,
    facts: keyFacts(result.facts).map(({ fact, key }) => ({ ...fact, key })),
    judgment,
    lead: leadOf(result.caseId, judgment),
    confirmations: load().confirmations[result.caseId] ?? {},
    source: source === "cases" ? "cases" : "inbox",
  };
}

async function firm(): Promise<Firm> {
  const s = load();
  const { env, ws } = ctx();
  return {
    messages: [...s.messages].reverse(),
    payments: [...s.payments].reverse(),
    aiEvents: [...s.aiEvents].reverse(),
    imports: s.imports.map(importNow).reverse(),
    // Off without a key, and off once the reading service has refused the key (server/reader-status.ts).
    readerReady: !!env.NEXUS_API_KEY && !keyRefused(env.NEXUS_API_KEY),
    hosted: env.HOSTED === "1",
    limits: await leftToday(env.DB, ws, today()),
    workspace: ws === BASE ? "base" : "private",
    visitorCopy: ws !== BASE,
    fee: FLAT_FEE,
    firm: FIRM,
    directory: s.directory,
    channels: { email: emailTransport(env).name, payments: stripeOn(env) ? "stripe" : "in_app" },
  };
}

function cleanConfirmation(raw: unknown): Confirmation | null {
  if (!raw || typeof raw !== "object") return null;
  const { value, reject } = raw as Confirmation;
  const out: Confirmation = {
    ...(typeof value === "string" && value.trim() ? { value: value.trim().slice(0, 200) } : {}),
    ...(reject === true ? { reject: true } : {}),
  };
  return out;
}

/** The finding the client is offered: the best eligible or waiting result. */
function offer(j: CaseJudgment): { finding: Finding; chargeId: string } | null {
  const best = j.best;
  if (!best || (best.status !== "eligible" && best.status !== "waiting")) return null;
  const hit = findCharge(j, best.chargeId);
  const finding = hit?.charge.findings.find((f) => f.remedy === best.remedy);
  return finding ? { finding, chargeId: best.chargeId } : null;
}

const MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
/** "2027-02-14" → "February 14, 2027". */
export const longDay = (d: string) => `${MONTHS[Number(d.slice(5, 7)) - 1]} ${Number(d.slice(8, 10))}, ${d.slice(0, 4)}`;

/** Why a first email can't go yet to a client whose best result is still waiting; null when it can. */
function scheduledReason(j: CaseJudgment, first: string): string | null {
  const best = j.best;
  return best?.status === "waiting" ? `Scheduled: ${first} qualifies on ${best.eligibleOn ? longDay(best.eligibleOn) : "a later date"}.` : null;
}

type AppEnv = { Bindings: Env };

/** Load a workspace, change it and save what changed: for work outside a request (an import job). */
async function updateWorkspace(env: Env, ws: string, fn: (s: Store) => void): Promise<void> {
  const s = await loadStore(env.DB, ws);
  const before = structuredClone(s);
  fn(s);
  await saveStore(env.DB, ws, before, s);
}

/**
 * Pick the request's workspace, load it, run the handler in its context, save what changed.
 * - SEED_MODE with x-seed-workspace: that workspace, BASE included (the seeding script).
 * - /api/public/*: BASE, read only.
 * - /api/portal/:token/...: the workspace that sent the link (a client's phone has no cookie).
 * - the Stripe webhook: none here; it finds the portal's workspace itself.
 * - everything else: the cookie's workspace. Only opening the dashboard (POST /api/check) makes a new
 *   copy of the sample firm, at most 50 a day per network; any other call without one is refused.
 */
async function withWorkspace(c: Context<AppEnv>, next: () => Promise<void>) {
  const env = c.env;
  const seedMode = env.SEED_MODE === "1";
  const clock = clockFrom(c.req.header("x-seed-clock"), seedMode);
  const seedWs = seedMode ? c.req.header("x-seed-workspace") : undefined;
  const path = c.req.path;
  if (path === STRIPE_WEBHOOK) return next();
  const readOnly = !seedWs && path.startsWith("/api/public/");
  const net = await networkKey(c.req.header("cf-connecting-ip"), clock.today());
  let ws: string;
  if (seedWs) ws = seedWs;
  else if (readOnly) ws = BASE;
  else {
    const cookieWs = getCookie(c, WORKSPACE_COOKIE);
    const portal = path.match(/^\/api\/portal\/([^/]+)/);
    if (portal) {
      const found = await findPortalWorkspace(env.DB, decodeURIComponent(portal[1]!), cookieWs);
      if (!found) return c.json({ error: BAD_PORTAL_LINK }, 404);
      ws = found;
    } else if (cookieWs && (await touchWorkspace(env.DB, cookieWs, clock.now()))) {
      ws = cookieWs;
      // The sample firm was seeded with new contents since this copy was made: start the copy over from it.
      if (!(await copyIsCurrent(env.DB, ws))) await resetWorkspace(env.DB, ws, clock.now());
    } else if (path === "/api/check" && c.req.method === "POST") {
      if (!(await takeCopy(env.DB, net, clock.today()))) return c.json({ error: TOO_MANY_COPIES }, 429);
      ws = await createWorkspace(env.DB, clock.now());
      const secure = new URL(c.req.url).protocol === "https:";
      setCookie(c, WORKSPACE_COOKIE, ws, { httpOnly: true, sameSite: "Lax", path: "/", maxAge: 86400, ...(secure ? { secure: true } : {}) });
    } else {
      return c.json({ error: NO_WORKSPACE }, 401);
    }
  }

  const store = await loadStore(env.DB, ws);
  const before = structuredClone(store);
  let cases: Promise<CaseRow[]> | null = null;
  let markSaved = () => {};
  const saved = new Promise<void>((r) => (markSaved = r));
  const context = { ws, net, store, clock, env, cases: () => (cases ??= listCases(env.DB, ws)), saved };
  try {
    await runWithContext(context, next);
    if (!readOnly) await saveStore(env.DB, ws, before, store);
  } finally {
    markSaved();
  }
}

/** The API, ready for a Worker's fetch: every route behind the workspace middleware. */
export function createApp() {
  const api = new Hono<AppEnv>();
  api.use("/api/*", withWorkspace);
  api.route("/", app);
  api.notFound((c) => c.json({ error: "not found" }, 404));
  return api;
}

/** Every route; createApp puts them behind the middleware. */
const app = new Hono<AppEnv>();

app.post("/api/check", async (c) => {
  const body = (await c.req.json().catch(() => ({}))) as CheckRequest;
  const asOf = body.asOf && isDay(body.asOf) ? body.asOf : today();
  const started = performance.now();
  const cases = (await readResults()).map((r) => view(r, asOf));
  const judgedInMs = Math.round((performance.now() - started) * 10) / 10;
  return c.json({ asOf, today: today(), notice: NOTICE, judgedInMs, cases, firm: await firm() } satisfies CheckResponse);
});

/** Whether reading new files works: the key is set and the reading service accepts it. Creates nothing. */
app.get("/api/public/reader-status", async (c) => c.json(await readerStatus(c.env.NEXUS_API_KEY)));

/** Numbers for the landing page: the sample firm, judged as of today. Creates nothing. */
app.get("/api/public/stats", async (c) => {
  const s = load();
  const asOf = today();
  const rows = await readResults();
  const bests = rows.map(({ result }) => judge(result, asOf).best);
  const best = bests.map((b) => b?.status);
  const horizon = addDays(asOf, 90);
  const upcoming = bests
    .filter((b) => b?.status === "waiting" && b.eligibleOn && b.eligibleOn <= horizon)
    .map((b) => b!.eligibleOn!)
    .sort();
  const read = new Set(rows.map((r) => r.result.caseId));
  const unread = (await waitingFolders(c.env)).filter((f) => !read.has(f.caseId)).length;
  const models = new Map<string, number>();
  const count = (m: string, n: number) => models.set(m, (models.get(m) ?? 0) + n);
  for (const { result } of rows) for (const [m, n] of Object.entries(result.totals.models)) count(m, n);
  for (const e of s.aiEvents) if (e.model) count(e.model, 1);
  const readMs = rows.map((r) => r.result.totals.ms).sort((x, y) => x - y);
  const median = readMs.length ? (readMs.length % 2 ? readMs[(readMs.length - 1) / 2]! : (readMs[readMs.length / 2 - 1]! + readMs[readMs.length / 2]!) / 2) : null;
  const petitions = Object.values(s.petitions);
  const portals = Object.values(s.portals);
  const stats: PublicStats = {
    firm: { name: FIRM.name, city: FIRM.city },
    asOf,
    clients: best.length,
    eligibleNow: best.filter((b) => b === "eligible").length,
    waiting: best.filter((b) => b === "waiting").length,
    upcoming,
    unread,
    contacted: Object.values(s.outreach).filter((o) => o.sentAt).length,
    saidYes: portals.filter((p) => p.saidYesAt).length,
    paid: s.payments.length,
    filed: petitions.filter((p) => p.status === "filed" || p.status === "hearing_set" || p.status === "granted" || p.status === "denied").length,
    granted: petitions.filter((p) => p.status === "granted").length,
    feesCollected: s.payments.reduce((sum, p) => sum + p.amount, 0),
    ai: {
      steps: rows.reduce((n, r) => n + r.result.totals.calls, 0) + s.aiEvents.filter((e) => e.model).length,
      models: [...models].map(([model, calls]) => ({ model, calls })).sort((x, y) => y.calls - x.calls || x.model.localeCompare(y.model)),
      medianReadSeconds: median === null ? null : Math.round(median / 100) / 10,
    },
  };
  return c.json(stats);
});

/** Back to the sample firm. Works in D1 directly, so the middleware's save has nothing to write. */
app.post("/api/workspace/reset", async (c) => {
  const { env, ws } = ctx();
  if (ws === BASE) return c.json({ error: "The sample firm itself can't be reset." }, 409);
  await resetWorkspace(env.DB, ws, now());
  return c.json({ ok: true });
});

/** The lawyer confirms, corrects or rejects one fact. `answer: null` undoes it. */
app.post("/api/confirm", async (c) => {
  const { caseId, key, answer } = (await c.req.json().catch(() => ({}))) as { caseId?: string; key?: string; answer?: unknown };
  if (!caseId || !CASE_ID.test(caseId) || !key || typeof key !== "string" || key.length > 300) return c.json({ error: "bad request" }, 400);
  const clean = answer === null ? null : cleanConfirmation(answer);
  if (answer !== null && !clean) return c.json({ error: "answer must be null or an object like { value } or { reject: true }" }, 400);
  update((s) => {
    const forCase = { ...s.confirmations[caseId] };
    if (clean) forCase[key] = clean;
    else delete forCase[key];
    s.confirmations[caseId] = forCase;
  });
  return c.json({ ok: true });
});

/** The lawyer has seen these inbox messages. */
app.post("/api/messages/read", async (c) => {
  const { ids } = (await c.req.json().catch(() => ({}))) as { ids?: unknown };
  if (!Array.isArray(ids) || ids.length > 500) return c.json({ error: "bad request" }, 400);
  const want = new Set(ids.filter((x): x is string => typeof x === "string"));
  update((s) => {
    for (const m of s.messages) if (want.has(m.id)) m.read = true;
  });
  return c.json({ ok: true });
});

// ---------- outreach ----------

async function caseFor(caseId: string) {
  if (!CASE_ID.test(caseId)) return null;
  const result = await readResult(caseId);
  if (!result) return null;
  const judgment = judge(result, today());
  return { result, judgment, ...nameParts(judgment.person.name) };
}

const TEMPLATE_CHECK_NAME = "Alex";

/** The firm's two emails as they stand, defaults until it edits them. */
function templates(): OutreachTemplate {
  return load().settings.template ?? { ...DEFAULT_TEMPLATE };
}

/** The checks for one email: a client's (with their case details forbidden) or a template's (with a stand-in first name). */
function emailChecks(draft: Draft, firstName: string, forbidden: string[]) {
  return checkOutreach(draft, { firstName, firmName: FIRM.name, lawyerName: FIRM.lawyer, forbidden });
}

/**
 * Every client's case details (cause numbers, courts, dates, offenses). The firm's template goes to
 * all of them, and an email is read before the client proves who they are, so no client's details
 * may appear in any email, whoever it is sent to.
 */
async function firmForbidden(): Promise<string[]> {
  const seen = new Set<string>();
  const out: string[] = [];
  for (const { result } of await readResults()) {
    for (const v of forbiddenFromFacts(result.facts)) {
      if (seen.has(v.toLowerCase())) continue;
      seen.add(v.toLowerCase());
      out.push(v);
    }
  }
  return out;
}

const templateView = async (t: OutreachTemplate) => {
  const forbidden = await firmForbidden();
  return {
    first: t.first,
    reminder: t.reminder,
    ...(t.updatedAt ? { updatedAt: t.updatedAt } : {}),
    checks: {
      first: emailChecks(fillTemplate(t.first, TEMPLATE_CHECK_NAME), TEMPLATE_CHECK_NAME, forbidden),
      reminder: emailChecks(fillTemplate(t.reminder, TEMPLATE_CHECK_NAME), TEMPLATE_CHECK_NAME, forbidden),
    },
  };
};

app.get("/api/outreach/template", async (c) => c.json(await templateView(templates())));

const isDraft = (x: unknown): x is Draft =>
  !!x && typeof x === "object" && typeof (x as Draft).subject === "string" && typeof (x as Draft).body === "string" && (x as Draft).subject.length <= 200 && (x as Draft).body.length <= 4000;

/** The firm edits either email. It is saved even while it fails a check; nothing is sent until it passes. */
app.put("/api/outreach/template", async (c) => {
  const body = (await c.req.json().catch(() => ({}))) as { first?: unknown; reminder?: unknown };
  if ((body.first !== undefined && !isDraft(body.first)) || (body.reminder !== undefined && !isDraft(body.reminder)) || (body.first === undefined && body.reminder === undefined)) {
    return c.json({ error: "Give first and/or reminder, each { subject, body }: a subject of at most 200 characters and a body of at most 4,000." }, 400);
  }
  const next: OutreachTemplate = { ...templates(), ...(body.first ? { first: body.first as Draft } : {}), ...(body.reminder ? { reminder: body.reminder as Draft } : {}), updatedAt: now() };
  update((s) => {
    s.settings.template = next;
  });
  return c.json(await templateView(next));
});

type Found = NonNullable<Awaited<ReturnType<typeof caseFor>>>;

/** The firm has a payment for this client: in the portal, or a check, cash or waiver it recorded. */
const paymentOf = (caseId: string) => load().payments.find((p) => p.caseId === caseId);

/** Why this client can't get a first email now; null when they can. */
function cantEmail(found: Found): string | null {
  if (!offer(found.judgment)) return "This client has no eligible or waiting result yet, so there is nothing to offer.";
  // A walk-in the firm took a payment from, or whose petition is under way, needs no outreach.
  if (paymentOf(found.result.caseId)) return "Already paid.";
  if (Object.values(load().petitions).some((p) => p.caseId === found.result.caseId)) return "Their petition is already under way.";
  return scheduledReason(found.judgment, found.first) ?? (load().outreach[found.result.caseId]?.sentAt ? "Already emailed." : null);
}

/** The client's email from the firm's template, checked against every client's case details. */
function fromTemplate(found: Found, forbidden: string[]): Outreach {
  const draft = fillTemplate(templates().first, found.first);
  return { caseId: found.result.caseId, draft, checks: emailChecks(draft, found.first, forbidden), source: "template", draftedAt: now() };
}

const failedCheck = (checks: Check[]) => {
  const bad = checks.find((x) => !x.ok);
  return bad ? `The email fails a check: ${CHECK_NAMES[bad.id] ?? bad.id}${bad.detail ? ` (${bad.detail})` : ""}.` : null;
};

/** Delivers one email and records it; throws with the reason when the channel refuses it. */
async function deliver(c: Context<AppEnv>, caseId: string, to: string, subject: string, body: string) {
  const transport = emailTransport(c.env);
  let delivery: { id: string };
  try {
    delivery = await transport.send({ to, subject, text: body });
  } catch (e) {
    throw new Error(`The email couldn't be sent: ${(e as Error).message.slice(0, 300)}`);
  }
  const at = now();
  update((s) => {
    s.messages.push({ id: newId("m"), at, caseId, direction: "out", channel: "email", to, subject, body, read: true });
  });
  return { at, via: transport.name, id: delivery.id };
}

/** The first email, with a new private portal link. Uses the client's own edited draft when there is one, else the template. */
async function sendFirst(c: Context<AppEnv>, found: Found): Promise<{ token: string; link: string }> {
  const why = cantEmail(found);
  if (why) throw new Error(why);
  const caseId = found.result.caseId;
  const saved = load().outreach[caseId];
  const forbidden = await firmForbidden();
  const o = saved?.source === "edited" ? saved : fromTemplate(found, forbidden);
  // Checked again at sending: an edited draft was checked when it was saved, the template may have changed since.
  const failed = failedCheck(emailChecks(o.draft, found.first, forbidden));
  if (failed) throw new Error(failed);
  const token = newId("p").toLowerCase();
  const link = `${new URL(c.req.url).origin}/app/#/portal/${token}`;
  const lead = leadOf(caseId, found.judgment);
  const sent = await deliver(c, caseId, lead.email, o.draft.subject, o.draft.body.replace("{{portal_link}}", link));
  update((s) => {
    s.portals[token] = { token, caseId, createdAt: sent.at, attempts: 0 };
    s.outreach[caseId] = { ...o, approvedAt: sent.at, sentAt: sent.at, token, deliveredVia: sent.via, deliveryId: sent.id };
  });
  return { token, link };
}

/** A reminder with the same portal link as the first email. */
async function sendReminder(c: Context<AppEnv>, found: Found): Promise<void> {
  const caseId = found.result.caseId;
  const o = load().outreach[caseId];
  if (!o?.sentAt || !o.token) throw new Error("Send the first email before a reminder.");
  if (paymentOf(caseId)) throw new Error("Already paid.");
  if (load().portals[o.token]?.saidYesAt) throw new Error("They already said yes.");
  if ((o.reminders?.length ?? 0) >= MAX_REMINDERS) throw new Error("Already reminded twice.");
  const draft = fillTemplate(templates().reminder, found.first);
  const failed = failedCheck(emailChecks(draft, found.first, await firmForbidden()));
  if (failed) throw new Error(failed);
  const link = `${new URL(c.req.url).origin}/app/#/portal/${o.token}`;
  const sent = await deliver(c, caseId, leadOf(caseId, found.judgment).email, draft.subject, draft.body.replace("{{portal_link}}", link));
  update((s) => {
    const cur = s.outreach[caseId]!;
    s.outreach[caseId] = { ...cur, reminders: [...(cur.reminders ?? []), { at: sent.at }] };
  });
}

/** The client's email, ready to read or edit before sending: the firm's template with their first name. */
app.post("/api/outreach/:caseId/draft", async (c) => {
  const found = await caseFor(c.req.param("caseId"));
  if (!found) return c.json({ error: "not found" }, 404);
  const why = cantEmail(found);
  if (why) return c.json({ error: why === "Already emailed." ? "Already sent." : why }, 409);
  const o = fromTemplate(found, await firmForbidden());
  update((s) => {
    s.outreach[o.caseId] = o;
  });
  return c.json(o);
});

/** The lawyer changes this one client's email; the firm's template is untouched. */
app.put("/api/outreach/:caseId", async (c) => {
  const found = await caseFor(c.req.param("caseId"));
  if (!found) return c.json({ error: "not found" }, 404);
  const prev = load().outreach[found.result.caseId];
  if (prev?.sentAt) return c.json({ error: "Nothing to edit." }, 409);
  const { subject, body } = (await c.req.json().catch(() => ({}))) as { subject?: unknown; body?: unknown };
  if (typeof subject !== "string" || typeof body !== "string" || subject.length > 200 || body.length > 4000) return c.json({ error: "bad request" }, 400);
  const draft = { subject, body };
  const forbidden = await firmForbidden();
  const o: Outreach = { ...(prev ?? fromTemplate(found, forbidden)), draft, checks: emailChecks(draft, found.first, forbidden), source: "edited", draftedAt: now() };
  update((s) => {
    s.outreach[o.caseId] = o;
  });
  return c.json(o);
});

/**
 * One client's first email, approved: it goes with a private portal link, through the in-app
 * mailbox or Resend when its key is set. Nothing is recorded if delivery fails.
 */
app.post("/api/outreach/:caseId/send", async (c) => {
  const found = await caseFor(c.req.param("caseId"));
  if (!found) return c.json({ error: "not found" }, 404);
  try {
    return c.json({ ok: true, ...(await sendFirst(c, found)) });
  } catch (e) {
    const msg = (e as Error).message;
    return c.json({ error: msg === "Already emailed." ? "Nothing to send." : msg }, msg.startsWith("The email couldn't be sent") ? 502 : 409);
  }
});

/** First emails or reminders to many clients at once. Each client's result says whether it went and, if not, why. */
app.post("/api/outreach/send", async (c) => {
  const { caseIds, kind } = (await c.req.json().catch(() => ({}))) as { caseIds?: unknown; kind?: unknown };
  if (!Array.isArray(caseIds) || caseIds.length === 0 || caseIds.length > 500 || !caseIds.every((x) => typeof x === "string") || (kind !== "first" && kind !== "reminder")) {
    return c.json({ error: "Give caseIds (1 to 500) and kind: first or reminder." }, 400);
  }
  const results: { caseId: string; ok: boolean; error?: string }[] = [];
  for (const caseId of caseIds as string[]) {
    const found = await caseFor(caseId);
    if (!found) {
      results.push({ caseId, ok: false, error: "No such client." });
      continue;
    }
    try {
      if (kind === "first") await sendFirst(c, found);
      else await sendReminder(c, found);
      results.push({ caseId, ok: true });
    } catch (e) {
      results.push({ caseId, ok: false, error: (e as Error).message });
    }
  }
  return c.json({ results });
});


// ---------- client portal ----------

async function portalFor(token: string) {
  if (!TOKEN.test(token)) return null;
  const p = load().portals[token];
  if (!p) return null;
  const found = await caseFor(p.caseId);
  return found ? { p, ...found } : null;
}

function inbox(caseId: string, subject: string, body: string) {
  update((s) => {
    s.messages.push({ id: newId("m"), at: now(), caseId, direction: "in", channel: "portal", subject, body, read: false });
  });
}

/**
 * Before identity is confirmed the portal shows only the first name and the firm. On the hosted sample
 * site it also shows a fictional client's last name and birth date, so a visitor can get past the check;
 * never for a client whose papers were uploaded, and never on a firm's own site.
 */
app.get("/api/portal/:token", async (c) => {
  const found = await portalFor(c.req.param("token"));
  if (!found) return c.json({ error: BAD_PORTAL_LINK }, 404);
  const { p, first } = found;
  if (!p.openedAt) {
    update((s) => {
      s.portals[p.token]!.openedAt = now();
    });
    inbox(p.caseId, `${first} opened the private link`, "They have not confirmed their identity yet.");
  }
  const dateOfBirth = found.judgment.person.dateOfBirth;
  const uploaded = load().imports.some((j) => j.caseId === p.caseId && j.folder === UPLOAD_FOLDER);
  const sample = ctx().env.HOSTED === "1" && !uploaded && dateOfBirth ? { lastName: found.last, dateOfBirth } : null;
  return c.json({ firstName: first, firm: FIRM, locked: !!p.lockedAt, canVerify: !!dateOfBirth, sample });
});

async function details(found: NonNullable<Awaited<ReturnType<typeof portalFor>>>) {
  const o = offer(found.judgment);
  if (!o) return { offer: null };
  const s = load();
  const p = s.portals[found.p.token]!;
  let ex: Explanation | undefined = s.explanations[found.result.caseId];
  const status = o.finding.status as "eligible" | "waiting";
  if (!ex || ex.remedy !== o.finding.remedy || ex.status !== status) {
    const r = await explainForClient(found.result.caseId, {
      firstName: found.first,
      remedy: o.finding.remedy,
      status,
      eligibleOn: o.finding.eligibleOn,
      reasons: o.finding.why,
      fee: FLAT_FEE,
    });
    ex = { caseId: found.result.caseId, text: r.draft.text, checks: r.checks, source: r.source, ...(r.model ? { model: r.model } : {}), at: now(), remedy: o.finding.remedy, status };
    const saved = ex;
    update((st) => {
      st.explanations[saved.caseId] = saved;
    });
  }
  return {
    // Which checkout the Pay button opens, so the portal can say whether card details are asked for.
    offer: { remedy: o.finding.remedy, status, eligibleOn: o.finding.eligibleOn, fee: FLAT_FEE, checkout: stripeOn(ctx().env) ? ("stripe" as const) : ("in_app" as const) },
    explanation: { text: ex.text, source: ex.source, model: ex.model ?? null },
    saidYesAt: p.saidYesAt ?? null,
    // A check, cash or waiver the firm recorded counts: the page then offers no checkout.
    paidAt: p.paidAt ?? paymentOf(p.caseId)?.at ?? null,
    // The address at arrest from the papers, for the client to confirm or change when they say yes.
    addressOnFile: identityFrom(keyFacts(found.result.facts), s.confirmations[found.result.caseId] ?? {}).address,
    address: p.address ?? null,
  };
}

app.post("/api/portal/:token/verify", async (c) => {
  const found = await portalFor(c.req.param("token"));
  if (!found) return c.json({ error: BAD_PORTAL_LINK }, 404);
  const { p } = found;
  const tooMany = `Too many tries. Please call ${FIRM.name} at ${FIRM.phone}.`;
  if (p.lockedAt) return c.json({ error: tooMany }, 423);
  // Every try is counted in the database before it is judged, so tries sent at once each get their
  // own number and a right answer among them can't slip past the limit.
  const { env, ws } = ctx();
  const tries = await countPortalTry(env.DB, ws, p.token);
  if (tries > MAX_PORTAL_TRIES) return c.json({ error: tooMany }, 423);
  const { lastName, dob } = (await c.req.json().catch(() => ({}))) as { lastName?: unknown; dob?: unknown };
  const want = found.judgment.person.dateOfBirth;
  const ok =
    typeof lastName === "string" &&
    typeof dob === "string" &&
    !!want &&
    lastName.trim().toLowerCase() === found.last.toLowerCase() &&
    dob === want;
  if (!ok) {
    if (tries >= MAX_PORTAL_TRIES) {
      await lockPortal(env.DB, ws, p.token, now());
      inbox(p.caseId, `Portal locked for ${found.first}`, `${MAX_PORTAL_TRIES} failed identity checks. Call the client to confirm who they are.`);
    }
    return c.json({ error: tries >= MAX_PORTAL_TRIES ? tooMany : "Those details don't match our file. Please check them and try again.", left: Math.max(0, MAX_PORTAL_TRIES - tries) }, 401);
  }
  const session = newId("s");
  const first = !p.verifiedAt;
  update((s) => {
    const q = s.portals[p.token]!;
    q.session = session;
    q.verifiedAt ??= now();
    // A right answer starts the count again, so a client who comes back another day isn't locked out.
    q.attempts = 0;
  });
  if (first) inbox(p.caseId, `${found.first} confirmed their identity`, "They can now see their result in the portal.");
  return c.json({ session, ...(await details(found)) });
});

async function authed(c: { req: { header: (n: string) => string | undefined; param: (n: string) => string } }) {
  const found = await portalFor(c.req.param("token"));
  const session = c.req.header("x-portal-session");
  if (!found || !session || found.p.session !== session) return null;
  return found;
}

app.get("/api/portal/:token/details", async (c) => {
  const found = await authed(c);
  if (!found) return c.json({ error: "Please confirm your identity again." }, 401);
  return c.json(await details(found));
});

app.post("/api/portal/:token/yes", async (c) => {
  const found = await authed(c);
  if (!found) return c.json({ error: "Please confirm your identity again." }, 401);
  if (!offer(found.judgment)) return c.json({ error: "Nothing to agree to yet." }, 409);
  const { address: given } = (await c.req.json().catch(() => ({}))) as { address?: unknown };
  const address = typeof given === "string" ? given.trim().replace(/\s+/g, " ") : "";
  if (!address || address.length > 200) return c.json({ error: "Give the mailing address where the court can reach you." }, 400);
  const first = !found.p.saidYesAt;
  const moved = !first && found.p.address !== address;
  update((s) => {
    const q = s.portals[found.p.token]!;
    q.saidYesAt ??= now();
    q.address = address;
  });
  if (first) inbox(found.p.caseId, `${found.first} said yes`, `They want the firm to go ahead, at the flat fee of $${FLAT_FEE.toLocaleString("en-US")}. Mailing address: ${address}.`);
  else if (moved) inbox(found.p.caseId, `${found.first} changed their mailing address`, `New mailing address: ${address}.`);
  return c.json(await details({ ...found, p: { ...found.p, address } }));
});

const OFFLINE = { check: "Paid by check", cash: "Paid in cash", waived: "Fee waived" } as const;

/** The lawyer records a payment taken outside the portal (check or cash) or waives the fee: the only way past the portal's checkout. */
app.post("/api/payments", async (c) => {
  const { caseId, method, note } = (await c.req.json().catch(() => ({}))) as { caseId?: unknown; method?: unknown; note?: unknown };
  if (typeof caseId !== "string" || typeof method !== "string" || !Object.hasOwn(OFFLINE, method) || (note !== undefined && typeof note !== "string")) {
    return c.json({ error: "Give caseId and a method: check, cash or waived." }, 400);
  }
  const found = await caseFor(caseId);
  if (!found) return c.json({ error: "not found" }, 404);
  if (!offer(found.judgment)) return c.json({ error: "This client has no eligible or waiting result, so there is nothing to take a payment for." }, 409);
  if (load().payments.some((p) => p.caseId === found.result.caseId)) return c.json({ error: "This client has already paid." }, 409);
  const how = method as keyof typeof OFFLINE;
  const extra = typeof note === "string" && note.trim() ? `: ${note.trim().slice(0, 200)}` : "";
  const payment: Payment = { id: newId("pay"), caseId: found.result.caseId, amount: how === "waived" ? 0 : FLAT_FEE, at: now(), method: how, note: `${OFFLINE[how]}${extra}` };
  update((s) => {
    s.payments.push(payment);
  });
  inbox(found.result.caseId, how === "waived" ? `${found.first}: fee waived` : paymentSubject(found.first, FLAT_FEE), `${OFFLINE[how]}${extra}.`);
  return c.json(payment);
});

const paymentSubject = (first: string, amount: number) => `Payment from ${first}: $${amount.toLocaleString("en-US")}`;

/**
 * In-app checkout: records the payment; no card details are collected. With both Stripe keys,
 * answers a Stripe Checkout URL instead, and the webhook records the payment.
 */
app.post("/api/portal/:token/pay", async (c) => {
  const found = await authed(c);
  if (!found) return c.json({ error: "Please confirm your identity again." }, 401);
  if (!found.p.saidYesAt) return c.json({ error: "Say yes first." }, 409);
  // Paid already, here or by a check, cash or waiver the firm recorded: no second charge.
  const paid = !!found.p.paidAt || !!paymentOf(found.p.caseId);
  const secret = stripeOn(c.env) ? c.env.STRIPE_SECRET_KEY : undefined;
  if (secret && !paid) {
    const token = found.p.token;
    const portalUrl = `${new URL(c.req.url).origin}/app/#/portal/${token}`;
    try {
      const session = await stripeCheckout(secret).createSession({ amountCents: FLAT_FEE * 100, caseId: found.p.caseId, token, successUrl: `${portalUrl}?paid=1`, cancelUrl: portalUrl });
      return c.json({ checkoutUrl: session.url });
    } catch (e) {
      return c.json({ error: `The checkout couldn't start: ${(e as Error).message.slice(0, 300)}` }, 502);
    }
  }
  if (!paid) {
    const at = now();
    update((s) => {
      s.portals[found.p.token]!.paidAt = at;
      s.payments.push({ id: newId("pay"), caseId: found.p.caseId, amount: FLAT_FEE, at, method: "in_app_checkout", note: "Paid through the in-app checkout" });
    });
    inbox(found.p.caseId, paymentSubject(found.first, FLAT_FEE), "Paid through the in-app checkout.");
  }
  return c.json(await details(found));
});

/**
 * Stripe tells us a Checkout session was paid. Outside the workspace middleware: it finds the
 * portal's workspace from the session's metadata and records the payment there, once.
 */
app.post(STRIPE_WEBHOOK, async (c) => {
  const env = c.env;
  const secret = env.STRIPE_WEBHOOK_SECRET;
  if (!secret) return c.json({ error: "not found" }, 404);
  const payload = await c.req.text();
  if (!(await verifyStripeSignature(payload, c.req.header("stripe-signature") ?? "", secret))) return c.json({ error: "bad signature" }, 400);
  let event: { type?: string; data?: { object?: { amount_total?: number; payment_status?: string; metadata?: { token?: string } } } };
  try {
    event = JSON.parse(payload);
  } catch {
    return c.json({ error: "bad request" }, 400);
  }
  // A card payment is settled when the session completes. A delayed method (a bank debit) completes
  // "unpaid" and settles later with async_payment_succeeded; only a paid session records a payment.
  if (event.type !== "checkout.session.completed" && event.type !== "checkout.session.async_payment_succeeded") return c.json({ ok: true });
  const session = event.data?.object;
  if (session?.payment_status !== "paid") return c.json({ ok: true });
  const token = session?.metadata?.token;
  if (!token || !TOKEN.test(token)) return c.json({ ok: true });
  const ws = await findPortalWorkspace(env.DB, token, undefined);
  if (!ws) return c.json({ ok: true });
  const cases = await listCases(env.DB, ws);
  await updateWorkspace(env, ws, (s) => {
    const p = s.portals[token];
    if (!p || p.paidAt) return;
    const at = now();
    const amount = typeof session?.amount_total === "number" ? session.amount_total / 100 : FLAT_FEE;
    const person = cases.find((r) => r.result.caseId === p.caseId)?.result;
    const first = person ? nameParts(judgeCase(person, { asOf: today(), confirmations: s.confirmations[p.caseId] ?? {} }).person.name).first : "the client";
    p.paidAt = at;
    s.payments.push({ id: newId("pay"), caseId: p.caseId, amount, at, method: "stripe", note: "Paid with Stripe Checkout" });
    s.messages.push({ id: newId("m"), at, caseId: p.caseId, direction: "in", channel: "portal", subject: paymentSubject(first, amount), body: "Paid with Stripe Checkout.", read: false });
  });
  return c.json({ ok: true });
});

// ---------- petitions and court tracker ----------

/**
 * The filing input for a charge's finding: the judgment, the identity and trusted facts, the
 * directory. For a petition already on file the finding needn't be eligible any more (the packet
 * of a filed petition still opens).
 */
async function filingInputFor(caseId: string, chargeId: string, remedy: string): Promise<{ input: FilingInput; finding: Finding; caseId: string } | null> {
  const found = await caseFor(caseId);
  if (!found) return null;
  const hit = findCharge(found.judgment, chargeId);
  const finding = hit?.charge.findings.find((f) => f.remedy === remedy);
  if (!hit || !finding) return null;
  const s = load();
  const confirmations = s.confirmations[found.result.caseId] ?? {};
  const facts = keyFacts(found.result.facts);
  const input: FilingInput = {
    judgment: found.judgment,
    arrest: hit.arrest,
    charge: hit.charge,
    finding,
    identity: identityFrom(facts, confirmations),
    facts,
    confirmations,
    segments: found.result.segments ?? [],
    directory: s.directory,
  };
  const address = Object.values(s.portals).find((p) => p.caseId === found.result.caseId && p.address)?.address;
  if (address) input.currentAddress = address;
  return { input, finding, caseId: found.result.caseId };
}

/** What a stored petition holds that shapes its packet. A petition drafted before the forms counts as attested when its text was. */
const stateOf = (p: Petition): PetitionState => ({
  fields: p.fields ?? {},
  attested: !!p.attestedAt || (!p.forms && p.text.includes(ATTESTATION)),
  ...(p.causeNumber ? { causeNumber: p.causeNumber } : {}),
});

/** A petition's packet, worked out from the case data now; null when its case or charge is gone. */
async function packetOf(p: Petition, state: PetitionState = stateOf(p)): Promise<PetitionPacket | null> {
  const found = await filingInputFor(p.caseId, p.chargeId, p.remedy);
  return found ? petitionPacket(found.input, state) : null;
}

/** The petition with its forms, fields and text brought up to date (a petition drafted before the forms gets them here). */
function withPacket(p: Petition, packet: PetitionPacket, state: PetitionState): Petition {
  return { ...p, forms: packet.forms, fields: state.fields, text: packet.text, ...(state.attested && !p.attestedAt ? { attestedAt: now() } : {}) };
}

const PETITION_NOT_FOUND = "This petition's case or charge is no longer in the file.";

export type PacketField = Omit<ResolvedField, "formId" | "name"> & { formTitle: string };
export type PacketFields = {
  forms: { form: string; title: string }[];
  /** The packet's documents in filing order, each served on its own at GET .../forms/<doc>.pdf: the cover letter, the forms, the exhibits. */
  documents: { doc: string; title: string }[];
  /** Whether the packet ends with exhibit pages from the case file (GET .../forms/exhibits.pdf). */
  exhibits: boolean;
  fields: PacketField[];
  /** Fields waiting for the lawyer (each shows as a [blank] and blocks "ready"). */
  forLawyer: number;
  /** What the clerk fills at filing, e.g. ["cause number", "court number"]. */
  clerk: string[];
};

const documentTitle = (doc: string, data: FilingData) => (doc === "cover-letter" ? coverLetterTitle(data) : doc === "exhibits" ? "Exhibits from the case file" : formTitle(doc));

function fieldsView(packet: PetitionPacket): PacketFields {
  const fields = packet.fields.map(({ formId: _id, name: _name, ...f }) => ({ ...f, formTitle: formTitle(f.form) }));
  const clerkKinds = new Set(packet.fields.filter((f) => f.clerk && !f.value).map((f) => f.clerk!));
  return {
    forms: packet.forms.map((form) => ({ form, title: formTitle(form) })),
    documents: packetDocuments(packet.data).map((doc) => ({ doc, title: documentTitle(doc, packet.data) })),
    exhibits: packetDocuments(packet.data).includes("exhibits"),
    fields,
    forLawyer: packet.fields.filter((f) => f.blank).length,
    clerk: [...(clerkKinds.has("cause") ? ["cause number"] : []), ...(clerkKinds.has("court") ? ["court number"] : [])],
  };
}

app.post("/api/petitions", async (c) => {
  const { caseId, chargeId, remedy } = (await c.req.json().catch(() => ({}))) as { caseId?: string; chargeId?: string; remedy?: string };
  if (typeof caseId !== "string" || !CASE_ID.test(caseId) || typeof chargeId !== "string" || (remedy !== "expunction" && remedy !== "nondisclosure")) return c.json({ error: "bad request" }, 400);
  const found = await filingInputFor(caseId, chargeId, remedy);
  if (!found) return c.json({ error: "not found" }, 404);
  if (found.finding.status !== "eligible") return c.json({ error: "Draft petitions only for results that are eligible today." }, 409);
  if (!load().payments.some((p) => p.caseId === found.caseId)) return c.json({ error: "Draft a petition only after the client has paid or you've recorded a waiver." }, 409);
  const id = `${found.caseId}__${chargeId}__${remedy}`.toLowerCase();
  const prev = load().petitions[id];
  // Never over one under way: that would drop the lawyer's fields, the approval and the history.
  if (prev) return c.json({ error: "This charge already has a petition. Open it on the Petitions page." }, 409);
  const state: PetitionState = { fields: {}, attested: false };
  const packet = petitionPacket(found.input, state);
  const at = now();
  const p: Petition = {
    id,
    caseId: found.caseId,
    chargeId,
    remedy,
    cite: found.finding.rule.cite,
    forms: packet.forms,
    fields: {},
    text: packet.text,
    draftedAt: at,
    status: "draft",
    history: [{ at, status: "draft" }],
  };
  update((s) => {
    s.petitions[id] = p;
  });
  return c.json(p);
});

/** The filled packet, or one document of it (a form's key, or "exhibits"), as a PDF the way the clerk will get it. */
async function packetPdf(c: Context<AppEnv>, id: string, only?: string): Promise<Response> {
  const p = load().petitions[id];
  if (!p) return c.text("Not found", 404);
  const found = await filingInputFor(p.caseId, p.chargeId, p.remedy);
  if (!found) return c.text(PETITION_NOT_FOUND, 404);
  const state = stateOf(p);
  const data = filingData(found.input);
  const read = async (key: string) => {
    const obj = await c.env.FILES.get(key);
    return obj ? new Uint8Array(await obj.arrayBuffer()) : null;
  };
  const fileDir = await caseFileDir(c.env.FILES, ctx().ws, p.caseId);
  if (only !== undefined && !packetDocuments(data).includes(only)) return c.text("This packet has no such document.", 404);
  let pdf: Uint8Array;
  try {
    // pdf-lib loads only when a packet is drawn.
    const { buildPacket } = await import("./forms/packet.ts");
    pdf = await buildPacket({ data, caseId: p.caseId, fileDir, fields: state.fields, ...(state.causeNumber ? { causeNumber: state.causeNumber } : {}), read, today: today(), ...(only !== undefined ? { only } : {}) });
  } catch (e) {
    return c.text(`The packet couldn't be built: ${(e as Error).message.slice(0, 200)}`, 500);
  }
  const name = only === undefined ? p.id : `${p.id}-${only.replace("#", "-")}`;
  return c.body(new Uint8Array(pdf), 200, {
    "Content-Type": "application/pdf",
    "Content-Disposition": `inline; filename="${name}.pdf"`,
    "X-Content-Type-Options": "nosniff",
    "Cache-Control": "no-store",
  });
}

app.get("/api/petitions/:id/packet.pdf", (c) => packetPdf(c, c.req.param("id")));

/** One form of the packet (its key, with "#" sent as %23), or the exhibits: /api/petitions/:id/forms/crt-acr-102.pdf */
app.get("/api/petitions/:id/forms/:doc", async (c) => {
  const doc = c.req.param("doc");
  if (!/^[a-z0-9-]{1,40}(#\d{1,2})?\.pdf$/.test(doc)) return c.text("Not found", 404);
  return packetPdf(c, c.req.param("id"), doc.slice(0, -4));
});

// ---------- after the order: letters to each office, and whether each was sent and confirmed ----------

export type LetterView = { key: string; kind: Letter["kind"]; title: string; to: string; sentOn?: string; confirmedOn?: string };

/** The petition's letters once the order is granted; [] before. Null when the petition or its case is gone. */
async function lettersOf(p: Petition): Promise<Letter[] | null> {
  if (p.status !== "granted") return [];
  const found = await filingInputFor(p.caseId, p.chargeId, p.remedy);
  if (!found) return null;
  return afterOrderLetters(filingData(found.input), { today: today(), grantedOn: grantedOn(p.history) ?? today(), ...(p.causeNumber ? { causeNumber: p.causeNumber } : {}) });
}

const recipient = (l: Letter) => (l.kind === "background" ? "a background-check company" : l.to[0]!);

app.get("/api/petitions/:id/letters", async (c) => {
  const p = load().petitions[c.req.param("id")];
  if (!p) return c.json({ error: "not found" }, 404);
  const letters = await lettersOf(p);
  if (!letters) return c.json({ error: PETITION_NOT_FOUND }, 404);
  return c.json(letters.map((l): LetterView => ({ key: l.key, kind: l.kind, title: l.title, to: recipient(l), ...p.notices?.[l.key] })));
});

app.get("/api/petitions/:id/letters/:file", async (c) => {
  const p = load().petitions[c.req.param("id")];
  const file = c.req.param("file");
  if (!p || !/^[a-z_-]{1,40}.pdf$/.test(file)) return c.text("Not found", 404);
  const letter = (await lettersOf(p))?.find((l) => l.key === file.slice(0, -4));
  if (!letter) return c.text("Not found", 404);
  const { letterPdf } = await import("./forms/letter-pdf.ts");
  return c.body(new Uint8Array(await letterPdf(letter)), 200, { "content-type": "application/pdf", "content-disposition": `inline; filename="${p.id}-${letter.key}.pdf"` });
});

/** Records a letter sent, or the office's confirmation that it complied; both go on the petition's history. */
app.post("/api/petitions/:id/notices", async (c) => {
  const id = c.req.param("id");
  const p = load().petitions[id];
  if (!p) return c.json({ error: "not found" }, 404);
  const { key, event, date } = (await c.req.json().catch(() => ({}))) as { key?: string; event?: string; date?: string };
  if (typeof key !== "string" || (event !== "sent" && event !== "confirmed") || (date !== undefined && !isDay(date))) return c.json({ error: "bad request" }, 400);
  if (p.status !== "granted") return c.json({ error: "Letters go out once the order is granted." }, 409);
  const letter = (await lettersOf(p))?.find((l) => l.key === key);
  if (!letter) return c.json({ error: "This order has no such letter." }, 404);
  const was = p.notices?.[key] ?? {};
  if (event === "confirmed" && !was.sentOn) return c.json({ error: "Record the letter as sent first." }, 409);
  const day = date ?? today();
  const note = event === "sent" ? `Sent to ${recipient(letter)}` : `Confirmed by ${recipient(letter)}`;
  const next: Petition = {
    ...p,
    notices: { ...p.notices, [key]: { ...was, ...(event === "sent" ? { sentOn: day } : { confirmedOn: day }) } },
    history: [...p.history, { at: now(), status: p.status, date: day, note }],
  };
  update((s) => {
    s.petitions[id] = next;
  });
  return c.json(next);
});

/** Every field of the packet: form, section, label, value, where the value came from and, for facts, the quote. */
app.get("/api/petitions/:id/fields", async (c) => {
  const p = load().petitions[c.req.param("id")];
  if (!p) return c.json({ error: "not found" }, 404);
  const packet = await packetOf(p);
  if (!packet) return c.json({ error: PETITION_NOT_FOUND }, 404);
  return c.json(fieldsView(packet));
});

/** The lawyer's changes to the forms; names are checked against the packet's forms. An empty value goes back to what the case gives. */
app.put("/api/petitions/:id/fields", async (c) => {
  const id = c.req.param("id");
  const p = load().petitions[id];
  if (!p) return c.json({ error: "not found" }, 404);
  if (p.status === "ready") return c.json({ error: "Reopen the petition to change it." }, 409);
  if (p.status !== "draft") return c.json({ error: `Can't change a ${p.status} petition.` }, 409);
  const body = (await c.req.json().catch(() => ({}))) as { fields?: unknown };
  if (!body.fields || typeof body.fields !== "object" || Array.isArray(body.fields)) return c.json({ error: "fields must be an object." }, 400);
  const entries = Object.entries(body.fields as Record<string, unknown>);
  if (entries.length > 500) return c.json({ error: "At most 500 fields at a time." }, 400);
  const current = await packetOf(p);
  if (!current) return c.json({ error: PETITION_NOT_FOUND }, 404);
  const known = new Map(current.fields.map((f) => [f.key, f]));
  const fields = { ...(p.fields ?? {}) };
  for (const [key, value] of entries) {
    const field = known.get(key);
    if (!field) return c.json({ error: `The packet has no field ${key.slice(0, 120)}.` }, 400);
    if (typeof value !== "string" || value.length > 500) return c.json({ error: `${field.label}: the value must be text of at most 500 characters.` }, 400);
    if (field.kind === "check" && value !== "Yes" && value !== "Off") return c.json({ error: `${field.label}: a box is "Yes" or "Off".` }, 400);
    if (value.trim() === "" && field.kind === "text") delete fields[key];
    else fields[key] = value;
  }
  const state = { ...stateOf(p), fields };
  const packet = await packetOf(p, state);
  if (!packet) return c.json({ error: PETITION_NOT_FOUND }, 404);
  // A changed packet needs a new consistency check, which the page runs after each save.
  const { review: _old, ...rest } = p;
  const next: Petition = withPacket(rest, packet, state);
  update((s) => {
    s.petitions[id] = next;
  });
  return c.json(next);
});

app.post("/api/petitions/:id/review", async (c) => {
  const id = c.req.param("id");
  const p = load().petitions[id];
  if (!p) return c.json({ error: "not found" }, 404);
  try {
    const r = await reviewPetition(p.caseId, id, p.text);
    const next: Petition = { ...p, review: { at: now(), model: r.model, issues: r.issues, dropped: r.dropped, ...(r.droppedWhy ? { droppedWhy: r.droppedWhy } : {}), ...(r.limited ? { limited: r.limited } : {}) } };
    update((s) => {
      s.petitions[id] = next;
    });
    return c.json({ ...next, ...(r.limited ? { limited: r.limited } : {}) });
  } catch (e) {
    return c.json({ error: `The review didn't finish: ${(e as Error).message.slice(0, 200)}` }, 502);
  }
});

const NEXT: Record<CourtStatus, CourtStatus[]> = {
  draft: ["ready"],
  ready: ["draft", "filed"],
  filed: ["hearing_set", "granted", "denied"],
  hearing_set: ["granted", "denied", "filed"],
  granted: [],
  denied: [],
};

app.post("/api/petitions/:id/status", async (c) => {
  const id = c.req.param("id");
  const p = load().petitions[id];
  if (!p) return c.json({ error: "not found" }, 404);
  const { status, date, note, causeNumber } = (await c.req.json().catch(() => ({}))) as { status?: CourtStatus; date?: string; note?: string; causeNumber?: string };
  if (!status || !NEXT[p.status].includes(status)) return c.json({ error: `Can't go from ${p.status} to ${status}.` }, 409);
  if (date !== undefined && !isDay(date)) return c.json({ error: "bad date" }, 400);
  if (status === "hearing_set" && !date) return c.json({ error: "Give the hearing date." }, 400);
  const blanks = blanksBlockingReady(p.text);
  if (status === "ready" && blanks.length) return c.json({ error: `Fill every [blank] in the draft first (${blanks.length} left).` }, 409);
  const entry = { at: now(), status, ...(date ? { date } : {}), ...(typeof note === "string" && note.trim() ? { note: note.trim().slice(0, 300) } : {}) };
  const cleanCause = typeof causeNumber === "string" && causeNumber.trim() ? causeNumber.trim().slice(0, 40) : undefined;
  let next: Petition = {
    ...p,
    status,
    history: [...p.history, entry],
    ...(status === "hearing_set" ? { hearingOn: date } : {}),
    ...(cleanCause ? { causeNumber: cleanCause } : {}),
  };
  // Filing with the clerk's cause number puts it on every form in the packet.
  if (status === "filed" && cleanCause) {
    const state = stateOf(next);
    const packet = await packetOf(next, state);
    next = packet ? withPacket(next, packet, state) : { ...next, text: withCauseNumber(p.text, cleanCause) };
  }
  update((s) => {
    s.petitions[id] = next;
  });
  return c.json(next);
});

/** The lawyer confirms they checked the client's full criminal history: the attestation replaces its blank. */
app.post("/api/petitions/:id/attest", async (c) => {
  const id = c.req.param("id");
  const p = load().petitions[id];
  if (!p) return c.json({ error: "not found" }, 404);
  if (p.status === "ready") return c.json({ error: "Reopen the petition to change it." }, 409);
  if (p.status !== "draft") return c.json({ error: `Can't attest a ${p.status} petition.` }, 409);
  if (!p.text.includes(ATTEST_BLANK)) return c.json({ error: "This petition has nothing to attest." }, 409);
  const state = { ...stateOf(p), attested: true };
  const packet = await packetOf(p, state);
  const next: Petition = packet ? { ...withPacket(p, packet, state), attestedAt: now() } : { ...p, text: withAttestation(p.text), attestedAt: now() };
  update((s) => {
    s.petitions[id] = next;
  });
  return c.json(next);
});

// ---------- firm directory ----------

app.put("/api/directory", async (c) => {
  const body = (await c.req.json().catch(() => ({}))) as { barNumber?: unknown; agencies?: unknown };
  if (typeof body.barNumber !== "string" || body.barNumber.length > 20) return c.json({ error: "barNumber must be a string of at most 20 characters." }, 400);
  if (!body.agencies || typeof body.agencies !== "object" || Array.isArray(body.agencies)) return c.json({ error: "agencies must be an object." }, 400);
  const entries = Object.entries(body.agencies as Record<string, unknown>);
  if (entries.length > 200) return c.json({ error: "At most 200 agencies." }, 400);
  const agencies: Directory["agencies"] = {};
  for (const [rawKey, raw] of entries) {
    if (rawKey.length > 120) return c.json({ error: "An agency key is too long." }, 400);
    if (!raw || typeof raw !== "object" || Array.isArray(raw)) return c.json({ error: "Each agency must be an object." }, 400);
    const { mail, email, source } = raw as { mail?: unknown; email?: unknown; source?: unknown };
    if (
      typeof mail !== "string" ||
      mail.length > 300 ||
      typeof email !== "string" ||
      email.length > 120 ||
      typeof source !== "string" ||
      source.length > 300
    ) {
      return c.json({ error: "Each agency needs mail, email and source strings within the limits." }, 400);
    }
    agencies[agencyKey(rawKey)] = { mail: mail.trim(), email: email.trim(), source: source.trim() };
  }
  const directory: Directory = { barNumber: body.barNumber.trim(), agencies };
  update((s) => {
    s.directory = directory;
  });
  return c.json(directory);
});

// ---------- import: read a prepared folder with Nexus Auto ----------

type Folder = { caseId: string; files: string[] };

async function r2Text(env: Env, key: string): Promise<string | null> {
  const obj = await env.FILES.get(key);
  return obj ? new TextDecoder().decode(await obj.arrayBuffer()) : null;
}

/** Folders whose pages are prepared in R2 (pages/index.json), waiting to be read. */
async function waitingFolders(env: Env): Promise<Folder[]> {
  const text = await r2Text(env, "pages/index.json");
  if (!text) return [];
  const { folders } = JSON.parse(text) as { folders?: Folder[] };
  return (folders ?? []).filter((f) => CASE_ID.test(f.caseId));
}

app.get("/api/imports/folders", async (c) => {
  const running = new Set(load().imports.filter((j) => importNow(j).status === "running").map((j) => j.caseId));
  const have = new Set((await readResults()).map((r) => r.result.caseId));
  const folders = (await waitingFolders(c.env)).map((f) => ({ caseId: f.caseId, files: f.files, imported: have.has(f.caseId), running: running.has(f.caseId) }));
  return c.json({ folders });
});

/**
 * A read still running this long after it started was cut off (the Worker's background time ran out,
 * or a call hung), so it shows as failed and the folder can be read again.
 */
const IMPORT_CUT_OFF_MS = 2 * 60_000;
const CUT_OFF = "The read stopped before it finished. Read the folder again.";
const CUT_OFF_UPLOAD = "The read stopped before it finished. Upload the papers again.";
function importNow(j: ImportJob): ImportJob {
  if (j.status !== "running" || Date.parse(now()) - Date.parse(j.startedAt) < IMPORT_CUT_OFF_MS) return j;
  return { ...j, status: "failed", error: j.folder === UPLOAD_FOLDER ? CUT_OFF_UPLOAD : CUT_OFF };
}

/** Where in R2 a case's prepared pages are: the manifest, and the directory of its page images. */
type PagesAt = { manifest: string; images: string };
const folderPages = (caseId: string): PagesAt => ({ manifest: `pages/${caseId}/manifest.json`, images: `pages/${caseId}` });
const uploadPages = (dir: string): PagesAt => ({ manifest: `${dir}/manifest.json`, images: `${dir}/pages` });

/**
 * Read a case's prepared pages and add the case to the workspace. Runs after the response
 * (waitUntil), once the request has saved the job, and writes through updateWorkspace.
 */
async function runImport(env: Env, ws: string, job: ImportJob, apiKey: string, requestSaved: Promise<void>, at: PagesAt): Promise<void> {
  await requestSaved;
  let writes = Promise.resolve();
  const set = (fn: (j: ImportJob) => void) =>
    (writes = writes
      .then(() =>
        updateWorkspace(env, ws, (s) => {
          const j = s.imports.find((x) => x.id === job.id);
          if (j) fn(j);
        }),
      )
      .catch(() => {}));
  try {
    const manifest = await r2Text(env, at.manifest);
    if (!manifest) throw new Error(`No prepared pages for ${job.caseId}.`);
    const pages = await loadPreparedPages(JSON.parse(manifest) as PageManifest, async (name) => {
      const obj = await env.FILES.get(`${at.images}/${name}`);
      if (!obj) throw new Error(`Page image ${name} is missing.`);
      return new Uint8Array(await obj.arrayBuffer());
    });
    const result = await readPages(job.caseId, pages, { apiKey, onProgress: (msg) => void set((j) => void j.progress.push(importLine(msg))) });
    await putCase(env.DB, ws, result, "inbox");
    await set((j) => {
      j.status = "done";
      j.finishedAt = now();
      j.progress.push(`Done: ${result.facts.length} facts read in ${(result.totals.ms / 1000).toFixed(1)} s`);
    });
  } catch (e) {
    // A refused key switches reading off for everyone, and the visitor gets plain words, not the service's reply.
    if (isRefusal(e)) noteRefused(apiKey);
    await set((j) => {
      j.status = "failed";
      j.finishedAt = now();
      j.error = isRefusal(e) ? READING_OFF : (e instanceof Error ? e.message : String(e)).slice(0, 300);
    });
  }
}

const NO_NEXUS = "NEXUS_API_KEY is not set, so Nexus Auto can't read the documents. Put it in packages/web/.dev.vars (see .dev.vars.example).";
/** The job's folder for an upload (a folder import names its folder). */
const UPLOAD_FOLDER = "upload";

/** Take one import from today's budgets, record the job and start the read of `dir` in the background. */
async function startImport(c: Context<AppEnv>, caseId: string, folder: string, at: PagesAt, apiKey: string): Promise<Response> {
  const { env, ws, saved } = ctx();
  const taken = await takeAi(env.DB, ws, "import", today(), ctx().net);
  if (!taken.ok) return c.json({ error: taken.message }, 429);
  const job: ImportJob = { id: newId("imp"), folder, caseId, startedAt: now(), status: "running", progress: [] };
  update((s) => {
    s.imports = s.imports.map(importNow);
    s.imports.push(job);
  });
  c.executionCtx.waitUntil(runImport(env, ws, structuredClone(job), apiKey, saved, at));
  return c.json(job);
}

app.post("/api/imports", async (c) => {
  const { env } = ctx();
  const { caseId } = (await c.req.json().catch(() => ({}))) as { caseId?: string };
  if (!caseId || !CASE_ID.test(caseId) || !(await waitingFolders(env)).some((f) => f.caseId === caseId)) return c.json({ error: "not found" }, 404);
  const apiKey = env.NEXUS_API_KEY;
  if (!apiKey) return c.json({ error: NO_NEXUS }, 409);
  if (load().imports.some((j) => j.caseId === caseId && importNow(j).status === "running")) return c.json({ error: "Already reading." }, 409);
  return startImport(c, caseId, caseId, folderPages(caseId), apiKey);
});

/**
 * A new client's papers, uploaded and prepared in the browser (server/uploads.ts): checked again,
 * kept in R2 under this workspace, then read like a folder, under the same budget.
 */
app.post("/api/uploads", async (c) => {
  const { env, ws } = ctx();
  const apiKey = env.NEXUS_API_KEY;
  if (!apiKey) return c.json({ error: NO_NEXUS }, 409);
  if (Number(c.req.header("content-length") ?? 0) > MAX_UPLOAD_BYTES) return c.json({ error: "These papers are too large to send at once. Remove some files and try again." }, 413);
  let form: FormData;
  try {
    form = await c.req.raw.formData();
  } catch {
    return c.json({ error: "The upload arrived incomplete. Choose the files again and retry." }, 400);
  }
  const parsed = await parseUpload(form);
  if (!parsed.ok) return c.json({ error: parsed.error }, 400);
  // An id no case, import or waiting folder of this workspace has, so an upload never takes another client's files.
  const taken = new Set([...(await readResults()).map((r) => r.result.caseId), ...load().imports.map((j) => j.caseId), ...(await waitingFolders(env)).map((f) => f.caseId)]);
  const caseId = caseIdFor(parsed.upload.name, taken);
  if (!caseId) return c.json({ error: "Type the client's first and last name." }, 400);
  const dir = uploadDir(ws, caseId);
  const started = await startImport(c, caseId, UPLOAD_FOLDER, uploadPages(dir), apiKey);
  // Stored only once the import is taken from today's budget, so a refused upload leaves nothing behind.
  if (started.ok) await storeUpload(env.FILES, dir, caseId, parsed.upload);
  return started;
});

/**
 * A reader progress line as Import shows it to the lawyer: plain words, without the model that read
 * the page ("classified a.pdf p1: booking_sheet (some-model)" → "Sorted a.pdf page 1: booking_sheet").
 */
export function importLine(msg: string): string {
  const m = /^(classified|turned|read) (.*?)(?: \([^()]*\))?$/.exec(msg);
  if (!m) return msg.charAt(0).toUpperCase() + msg.slice(1);
  const verb = { classified: "Sorted", turned: "Turned", read: "Read" }[m[1] as "classified" | "turned" | "read"];
  return `${verb} ${m[2]!.replace(/ p(\d+)\b/, " page $1")}`;
}

// ---------- source documents ----------

/**
 * A source file, so the lawyer can check a quote against the page: a PDF, or a photo or scan.
 * Only files the reader read, from this workspace's cases; an uploaded case's from its own upload.
 */
app.get("/api/files/:caseId/:file", async (c) => {
  const { caseId, file } = c.req.param();
  if (!CASE_ID.test(caseId) || !CASE_FILE.test(file)) return c.text("Not found", 404);
  const result = await readResult(caseId);
  if (!result || !result.files.some((f) => f.file === file)) return c.text("Not found", 404);
  const obj = await c.env.FILES.get(`${await caseFileDir(c.env.FILES, ctx().ws, caseId)}/${file}`);
  if (!obj) return c.text("Not found", 404);
  return c.body(new Uint8Array(await obj.arrayBuffer()), 200, {
    "Content-Type": CONTENT_TYPE[kindOfName(file.toLowerCase().replace(/\.jpeg$/, ".jpg")) ?? "pdf"],
    "Content-Disposition": `inline; filename="${file}"`,
    "X-Content-Type-Options": "nosniff",
    "Cache-Control": "no-store",
  });
});
