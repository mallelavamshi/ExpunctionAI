/**
 * The web app's API.
 * - Cases: reads the case reader's output (out/<case>.json) and runs the eligibility rules on it.
 *   Judging is pure and makes no AI calls.
 * - Firm records (confirmations, outreach, portal, payments, petitions, court status, AI events)
 *   live in the store (server/store.ts).
 * - Nexus Auto drafts emails and client explanations and proofreads petitions (server/ai.ts);
 *   code checks every draft before anyone sees it.
 * Nothing is really sent or charged: the outbox and payments are demo records.
 */
import { existsSync, readdirSync, readFileSync, statSync, writeFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { Hono } from "hono";
import { isDay, judgeCase, keyFacts, NOTICE, today } from "@expunction/judge";
import type { CaseJudgment, Confirmation, Finding } from "@expunction/judge";
import { readCase as readFolder, type CaseResult, type Fact } from "@expunction/reader";
import { draftOutreach, explainForClient, FIRM, reviewPetition } from "./ai.ts";
import { agencyKey, type Directory } from "./directory.ts";
import { identityFrom } from "./identity.ts";
import { checkOutreach, forbiddenFromFacts } from "./checks.ts";
import { ATTEST_BLANK, blanksBlockingReady, draftPetition, findCharge, withAttestation, withCauseNumber } from "./petition.ts";
import {
  DATA_FILE,
  load,
  newId,
  now,
  update,
  type AppAiEvent,
  type CourtStatus,
  type Explanation,
  type ImportJob,
  type Message,
  type Outreach,
  type Payment,
  type Petition,
  type Portal,
} from "./store.ts";

const REPO = resolve(import.meta.dirname, "../../..");
const OUT = resolve(process.env.EXPUNCTION_OUT ?? join(REPO, "out"));
const DOCS = resolve(process.env.EXPUNCTION_DOCS ?? join(REPO, "fixtures", "cases"));
/** Folders of PDFs waiting to be imported (read by Nexus Auto). */
const INBOX = resolve(process.env.EXPUNCTION_INBOX ?? join(REPO, "fixtures", "inbox"));

export const FLAT_FEE = 1500;
const MAX_PORTAL_TRIES = 5;

const CASE_ID = /^[a-z0-9][a-z0-9-]{0,63}$/;
const PDF_NAME = /^\w[\w.-]{0,127}\.pdf$/i;
const TOKEN = /^[a-z0-9_]{8,64}$/;

export type KeyedFact = Fact & { key: string };
export type Stage = "new" | "drafted" | "contacted" | "opened" | "verified" | "said_yes" | "paid" | "petition" | "filed" | "hearing_set" | "granted" | "denied";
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
  nexusConfigured: boolean;
  dataFile: string;
  fee: number;
  firm: typeof FIRM;
  directory: Directory;
};
export type CheckRequest = { asOf?: string };
export type CheckResponse = { asOf: string; today: string; notice: string; judgedInMs: number; cases: CaseView[]; firm: Firm };

// ---------- cases ----------

function readResult(caseId: string): CaseResult | null {
  const p = join(OUT, `${caseId}.json`);
  return existsSync(p) ? (JSON.parse(readFileSync(p, "utf8")) as CaseResult) : null;
}

function readResults(): CaseResult[] {
  if (!existsSync(OUT)) return [];
  return readdirSync(OUT)
    .filter((f) => f.endsWith(".json") && !f.endsWith(".judgment.json"))
    .sort()
    .map((f) => JSON.parse(readFileSync(join(OUT, f), "utf8")) as CaseResult);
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
  if (petitions.length) return "petition";
  const portal = Object.values(s.portals).find((p) => p.caseId === caseId);
  if (portal?.paidAt) return "paid";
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
    email: `${first}.${last}`.toLowerCase().replace(/[^a-z.]/g, "") + "@example.com",
    canContact: j.best?.status === "eligible" || j.best?.status === "waiting",
    ...(s.outreach[caseId] ? { outreach: s.outreach[caseId] } : {}),
    ...(portal ? { portal: portalView } : {}),
    ...(s.payments.find((p) => p.caseId === caseId) ? { payment: s.payments.find((p) => p.caseId === caseId)! } : {}),
    petitions: Object.values(s.petitions).filter((p) => p.caseId === caseId),
  };
}

function view(result: CaseResult, asOf: string): CaseView {
  const judgment = judge(result, asOf);
  return {
    ...result,
    facts: keyFacts(result.facts).map(({ fact, key }) => ({ ...fact, key })),
    judgment,
    lead: leadOf(result.caseId, judgment),
    confirmations: load().confirmations[result.caseId] ?? {},
    source: existsSync(join(DOCS, result.caseId)) ? "cases" : "inbox",
  };
}

function firm(): Firm {
  const s = load();
  return {
    messages: [...s.messages].reverse(),
    payments: [...s.payments].reverse(),
    aiEvents: [...s.aiEvents].reverse(),
    imports: [...s.imports].reverse(),
    nexusConfigured: !!process.env.NEXUS_API_KEY,
    dataFile: DATA_FILE.replace(REPO, "").replace(/\\/g, "/").replace(/^\//, ""),
    fee: FLAT_FEE,
    firm: FIRM,
    directory: s.directory,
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

export const app = new Hono();

app.post("/api/check", async (c) => {
  const body = (await c.req.json().catch(() => ({}))) as CheckRequest;
  const asOf = body.asOf && isDay(body.asOf) ? body.asOf : today();
  const started = performance.now();
  const cases = readResults().map((r) => view(r, asOf));
  const judgedInMs = Math.round((performance.now() - started) * 10) / 10;
  return c.json({ asOf, today: today(), notice: NOTICE, judgedInMs, cases, firm: firm() } satisfies CheckResponse);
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

function caseFor(caseId: string) {
  if (!CASE_ID.test(caseId)) return null;
  const result = readResult(caseId);
  if (!result) return null;
  const judgment = judge(result, today());
  return { result, judgment, ...nameParts(judgment.person.name) };
}

app.post("/api/outreach/:caseId/draft", async (c) => {
  const found = caseFor(c.req.param("caseId"));
  if (!found) return c.json({ error: "not found" }, 404);
  if (!offer(found.judgment)) return c.json({ error: "This client has no eligible or waiting result yet, so there is nothing to offer." }, 409);
  if (load().outreach[found.result.caseId]?.sentAt) return c.json({ error: "Already sent." }, 409);
  const forbidden = forbiddenFromFacts(found.result.facts);
  const r = await draftOutreach(found.result.caseId, found.first, forbidden);
  const o: Outreach = { caseId: found.result.caseId, draft: r.draft, checks: r.checks, source: r.source, ...(r.model ? { model: r.model } : {}), draftedAt: now() };
  update((s) => {
    s.outreach[o.caseId] = o;
  });
  return c.json(o);
});

app.put("/api/outreach/:caseId", async (c) => {
  const found = caseFor(c.req.param("caseId"));
  if (!found) return c.json({ error: "not found" }, 404);
  const prev = load().outreach[found.result.caseId];
  if (!prev || prev.sentAt) return c.json({ error: "Nothing to edit." }, 409);
  const { subject, body } = (await c.req.json().catch(() => ({}))) as { subject?: unknown; body?: unknown };
  if (typeof subject !== "string" || typeof body !== "string" || subject.length > 200 || body.length > 4000) return c.json({ error: "bad request" }, 400);
  const draft = { subject, body };
  const checks = checkOutreach(draft, { firstName: found.first, firmName: FIRM.name, lawyerName: FIRM.lawyer, forbidden: forbiddenFromFacts(found.result.facts) });
  const o: Outreach = { ...prev, draft, checks, source: "edited", draftedAt: now() };
  update((s) => {
    s.outreach[o.caseId] = o;
  });
  return c.json(o);
});

/** The lawyer approves the draft: it goes to the demo outbox, with a private portal link. */
app.post("/api/outreach/:caseId/send", async (c) => {
  const found = caseFor(c.req.param("caseId"));
  if (!found) return c.json({ error: "not found" }, 404);
  const caseId = found.result.caseId;
  const o = load().outreach[caseId];
  if (!o || o.sentAt) return c.json({ error: "Nothing to send." }, 409);
  if (!o.checks.every((x) => x.ok)) return c.json({ error: "The draft fails a check. Fix it before sending." }, 409);
  const token = newId("p").toLowerCase();
  const origin = new URL(c.req.url).origin;
  const link = `${origin}/#/portal/${token}`;
  const lead = leadOf(caseId, found.judgment);
  const at = now();
  update((s) => {
    s.portals[token] = { token, caseId, createdAt: at, attempts: 0 };
    s.outreach[caseId] = { ...o, approvedAt: at, sentAt: at, token };
    s.messages.push({ id: newId("m"), at, caseId, direction: "out", channel: "email", to: lead.email, subject: o.draft.subject, body: o.draft.body.replace("{{portal_link}}", link), read: true });
  });
  return c.json({ ok: true, token, link });
});

// ---------- client portal ----------

function portalFor(token: string) {
  if (!TOKEN.test(token)) return null;
  const p = load().portals[token];
  if (!p) return null;
  const found = caseFor(p.caseId);
  return found ? { p, ...found } : null;
}

function inbox(caseId: string, subject: string, body: string) {
  update((s) => {
    s.messages.push({ id: newId("m"), at: now(), caseId, direction: "in", channel: "portal", subject, body, read: false });
  });
}

/** Before identity is confirmed the portal shows only the first name and the firm. */
app.get("/api/portal/:token", (c) => {
  const found = portalFor(c.req.param("token"));
  if (!found) return c.json({ error: "This link isn't valid. Please call the office." }, 404);
  const { p, first } = found;
  if (!p.openedAt) {
    update((s) => {
      s.portals[p.token]!.openedAt = now();
    });
    inbox(p.caseId, `${first} opened the private link`, "They have not confirmed their identity yet.");
  }
  return c.json({ firstName: first, firm: FIRM, locked: !!p.lockedAt, canVerify: !!found.judgment.person.dateOfBirth });
});

async function details(found: NonNullable<ReturnType<typeof portalFor>>) {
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
    offer: { remedy: o.finding.remedy, status, eligibleOn: o.finding.eligibleOn, fee: FLAT_FEE },
    explanation: { text: ex.text, source: ex.source, model: ex.model ?? null },
    saidYesAt: p.saidYesAt ?? null,
    paidAt: p.paidAt ?? null,
  };
}

app.post("/api/portal/:token/verify", async (c) => {
  const found = portalFor(c.req.param("token"));
  if (!found) return c.json({ error: "This link isn't valid. Please call the office." }, 404);
  const { p } = found;
  if (p.lockedAt) return c.json({ error: `Too many tries. Please call ${FIRM.name} at ${FIRM.phone}.` }, 423);
  const { lastName, dob } = (await c.req.json().catch(() => ({}))) as { lastName?: unknown; dob?: unknown };
  const want = found.judgment.person.dateOfBirth;
  const ok =
    typeof lastName === "string" &&
    typeof dob === "string" &&
    !!want &&
    lastName.trim().toLowerCase() === found.last.toLowerCase() &&
    dob === want;
  if (!ok) {
    const attempts = p.attempts + 1;
    update((s) => {
      s.portals[p.token]!.attempts = attempts;
      if (attempts >= MAX_PORTAL_TRIES) s.portals[p.token]!.lockedAt = now();
    });
    if (attempts >= MAX_PORTAL_TRIES) inbox(p.caseId, `Portal locked for ${found.first}`, `${MAX_PORTAL_TRIES} failed identity checks. Call the client to confirm who they are.`);
    return c.json({ error: attempts >= MAX_PORTAL_TRIES ? `Too many tries. Please call ${FIRM.name} at ${FIRM.phone}.` : "Those details don't match our file. Please check them and try again.", left: Math.max(0, MAX_PORTAL_TRIES - attempts) }, 401);
  }
  const session = newId("s");
  const first = !p.verifiedAt;
  update((s) => {
    const q = s.portals[p.token]!;
    q.session = session;
    q.verifiedAt ??= now();
  });
  if (first) inbox(p.caseId, `${found.first} confirmed their identity`, "They can now see their result in the portal.");
  return c.json({ session, ...(await details(found)) });
});

function authed(c: { req: { header: (n: string) => string | undefined; param: (n: string) => string } }) {
  const found = portalFor(c.req.param("token"));
  const session = c.req.header("x-portal-session");
  if (!found || !session || found.p.session !== session) return null;
  return found;
}

app.get("/api/portal/:token/details", async (c) => {
  const found = authed(c);
  if (!found) return c.json({ error: "Please confirm your identity again." }, 401);
  return c.json(await details(found));
});

app.post("/api/portal/:token/yes", async (c) => {
  const found = authed(c);
  if (!found) return c.json({ error: "Please confirm your identity again." }, 401);
  if (!offer(found.judgment)) return c.json({ error: "Nothing to agree to yet." }, 409);
  if (!found.p.saidYesAt) {
    update((s) => {
      s.portals[found.p.token]!.saidYesAt = now();
    });
    inbox(found.p.caseId, `${found.first} said yes`, `They want the firm to go ahead, at the flat fee of $${FLAT_FEE.toLocaleString("en-US")}.`);
  }
  return c.json(await details(found));
});

/** Demo payment: no card details are collected and nothing is charged. */
app.post("/api/portal/:token/pay", async (c) => {
  const found = authed(c);
  if (!found) return c.json({ error: "Please confirm your identity again." }, 401);
  if (!found.p.saidYesAt) return c.json({ error: "Say yes first." }, 409);
  if (!found.p.paidAt) {
    const at = now();
    update((s) => {
      s.portals[found.p.token]!.paidAt = at;
      s.payments.push({ id: newId("pay"), caseId: found.p.caseId, amount: FLAT_FEE, at, method: "demo", note: "Demo payment: no card was charged" });
    });
    inbox(found.p.caseId, `Payment from ${found.first}: $${FLAT_FEE.toLocaleString("en-US")} (demo)`, "Demo payment recorded. No card was charged.");
  }
  return c.json(await details(found));
});

// ---------- petitions and court tracker ----------

app.post("/api/petitions", async (c) => {
  const { caseId, chargeId, remedy } = (await c.req.json().catch(() => ({}))) as { caseId?: string; chargeId?: string; remedy?: string };
  const found = caseId ? caseFor(caseId) : null;
  if (!found || typeof chargeId !== "string" || (remedy !== "expunction" && remedy !== "nondisclosure")) return c.json({ error: "bad request" }, 400);
  const hit = findCharge(found.judgment, chargeId);
  const finding = hit?.charge.findings.find((f) => f.remedy === remedy);
  if (!hit || !finding) return c.json({ error: "not found" }, 404);
  if (finding.status !== "eligible") return c.json({ error: "Draft petitions only for results that are eligible today." }, 409);
  const id = `${found.result.caseId}__${chargeId}__${remedy}`.toLowerCase();
  const s = load();
  const prev = s.petitions[id];
  if (prev && prev.status !== "draft" && prev.status !== "ready") return c.json({ error: "Already filed." }, 409);
  const identity = identityFrom(keyFacts(found.result.facts), s.confirmations[found.result.caseId] ?? {});
  const text = draftPetition({ judgment: found.judgment, arrest: hit.arrest, charge: hit.charge, finding, identity, directory: s.directory });
  const at = now();
  const p: Petition = { id, caseId: found.result.caseId, chargeId, remedy, cite: finding.rule.cite, text, draftedAt: at, status: "draft", history: [{ at, status: "draft" }] };
  update((s) => {
    s.petitions[id] = p;
  });
  return c.json(p);
});

app.put("/api/petitions/:id", async (c) => {
  const id = c.req.param("id");
  const p = load().petitions[id];
  if (!p) return c.json({ error: "not found" }, 404);
  const { text } = (await c.req.json().catch(() => ({}))) as { text?: unknown };
  if (typeof text !== "string" || text.length > 40000) return c.json({ error: "bad request" }, 400);
  const { review: _old, ...rest } = p;
  const next: Petition = { ...rest, text };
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
    const next: Petition = { ...p, review: { at: now(), model: r.model, issues: r.issues, dropped: r.dropped, droppedWhy: r.droppedWhy } };
    update((s) => {
      s.petitions[id] = next;
    });
    return c.json(next);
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
  const next: Petition = {
    ...p,
    status,
    history: [...p.history, entry],
    ...(status === "hearing_set" ? { hearingOn: date } : {}),
    ...(cleanCause ? { causeNumber: cleanCause } : {}),
    ...(status === "filed" && cleanCause ? { text: withCauseNumber(p.text, cleanCause) } : {}),
  };
  update((s) => {
    s.petitions[id] = next;
  });
  return c.json(next);
});

/** The lawyer confirms they checked the client's full criminal history: replaces the attestation blank. */
app.post("/api/petitions/:id/attest", (c) => {
  const id = c.req.param("id");
  const p = load().petitions[id];
  if (!p) return c.json({ error: "not found" }, 404);
  if (p.status !== "draft" && p.status !== "ready") return c.json({ error: `Can't attest a ${p.status} petition.` }, 409);
  if (!p.text.includes(ATTEST_BLANK)) return c.json({ error: "This petition has nothing to attest." }, 409);
  const next: Petition = { ...p, text: withAttestation(p.text) };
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

// ---------- import: read a folder of PDFs with Nexus Auto ----------

app.get("/api/imports/folders", (c) => {
  if (!existsSync(INBOX)) return c.json({ folders: [], inbox: INBOX.replace(REPO, "").replace(/\\/g, "/") });
  const running = new Set(load().imports.filter((j) => j.status === "running").map((j) => j.caseId));
  const folders = readdirSync(INBOX)
    .filter((f) => CASE_ID.test(f) && statSync(join(INBOX, f)).isDirectory())
    .map((f) => {
      const pdfs = readdirSync(join(INBOX, f)).filter((x) => PDF_NAME.test(x));
      return { caseId: f, files: pdfs, imported: existsSync(join(OUT, `${f}.json`)), running: running.has(f) };
    })
    .filter((f) => f.files.length);
  return c.json({ folders, inbox: INBOX.replace(REPO, "").replace(/\\/g, "/").replace(/^\//, "") });
});

app.post("/api/imports", async (c) => {
  const { caseId } = (await c.req.json().catch(() => ({}))) as { caseId?: string };
  if (!caseId || !CASE_ID.test(caseId) || !existsSync(join(INBOX, caseId))) return c.json({ error: "not found" }, 404);
  if (!process.env.NEXUS_API_KEY) return c.json({ error: "NEXUS_API_KEY is not set, so Nexus Auto can't read the documents." }, 409);
  if (load().imports.some((j) => j.caseId === caseId && j.status === "running")) return c.json({ error: "Already reading." }, 409);
  const job: ImportJob = { id: newId("imp"), folder: caseId, caseId, startedAt: now(), status: "running", progress: [] };
  update((s) => {
    s.imports.push(job);
  });
  const set = (fn: (j: ImportJob) => void) =>
    update((s) => {
      const j = s.imports.find((x) => x.id === job.id);
      if (j) fn(j);
    });
  void readFolder(join(INBOX, caseId), { onProgress: (msg) => set((j) => void j.progress.push(msg)) })
    .then((result) => {
      writeFileSync(join(OUT, `${caseId}.json`), JSON.stringify(result, null, 2));
      set((j) => {
        j.status = "done";
        j.finishedAt = now();
        j.progress.push(`done: ${result.facts.length} facts from ${result.totals.calls} Nexus calls in ${(result.totals.ms / 1000).toFixed(1)} s`);
      });
    })
    .catch((e: unknown) =>
      set((j) => {
        j.status = "failed";
        j.finishedAt = now();
        j.error = (e instanceof Error ? e.message : String(e)).slice(0, 300);
      }),
    );
  return c.json(job);
});

// ---------- source documents ----------

/** The source PDF, so the lawyer can check a quote against the page. Only files the reader read. */
app.get("/api/files/:caseId/:file", (c) => {
  const { caseId, file } = c.req.param();
  if (!CASE_ID.test(caseId) || !PDF_NAME.test(file)) return c.text("Not found", 404);
  const result = readResult(caseId);
  if (!result || !result.files.some((f) => f.file === file)) return c.text("Not found", 404);
  const path = [join(DOCS, caseId, file), join(INBOX, caseId, file)].find((p) => existsSync(p));
  if (!path) return c.text("Not found", 404);
  return c.body(new Uint8Array(readFileSync(path)), 200, {
    "Content-Type": "application/pdf",
    "Content-Disposition": `inline; filename="${file}"`,
    "X-Content-Type-Options": "nosniff",
    "Cache-Control": "no-store",
  });
});

app.notFound((c) => c.json({ error: "not found" }, 404));
