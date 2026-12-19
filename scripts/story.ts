/**
 * pnpm story [--no-ai] [--out <file>]
 *
 * Writes seed/firm.json, the sample firm's history, by playing seed/story.json through the app's
 * own API: drafts, sends, portal visits, payments, petitions and court dates, each at the time the
 * story gives (x-seed-clock, honoured only in SEED_MODE). Every draft, explanation and proofread is
 * a real Nexus Auto call checked by code, exactly as in the app. Nothing here is typed by hand.
 *
 * --no-ai runs the same flow without a key (templates and code checks only), to test the story. It
 * needs --out: placeholder text must never replace the real seed/firm.json.
 */
import { readFileSync, writeFileSync } from "node:fs";
import { join, resolve } from "node:path";
import type { CaseJudgment } from "../packages/judge/src/index.ts";
import type { CaseResult } from "../packages/reader/src/core.ts";
import { createApp, nameParts } from "../packages/web/server/api.ts";
import type { Env } from "../packages/web/server/env.ts";
import { ATTEST_BLANK } from "../packages/web/server/petition.ts";
import { BASE, loadStore } from "../packages/web/server/repo.ts";
import { openSqliteD1 } from "../packages/web/server/sqlite-d1.ts";
import { buildSeedSql } from "./seed-data.ts";
import { confirmationsFor, judgmentsForStory, validateStory, type Story } from "./story-check.ts";

const ROOT = resolve(import.meta.dirname, "..");
const SEED = join(ROOT, "seed");
const FIXTURES = join(ROOT, "fixtures");
const noAi = process.argv.includes("--no-ai");
const outAt = process.argv.indexOf("--out");
const out = outAt > 0 ? resolve(process.argv[outAt + 1] ?? "") : join(SEED, "firm.json");
if (noAi && outAt < 0) {
  console.error("--no-ai writes placeholder text: give --out <file> so seed/firm.json is left alone.");
  process.exit(1);
}

const key = noAi ? undefined : process.env.NEXUS_API_KEY;
if (!noAi && !key) {
  console.error("Set NEXUS_API_KEY (or run with --no-ai to test the story without AI).");
  process.exit(1);
}

const story = JSON.parse(readFileSync(join(SEED, "story.json"), "utf8")) as Story;
const lastDay = story.flatMap((c) => c.steps.map((s) => s.at)).sort().at(-1)!.slice(0, 10);
const judgments = await judgmentsForStory(SEED, FIXTURES, lastDay);
const problems = validateStory(story, judgments);
if (problems.length) {
  console.error(`seed/story.json has ${problems.length} problem(s):\n${problems.join("\n")}`);
  process.exit(1);
}

const db = openSqliteD1(":memory:");
for (const sql of await buildSeedSql(SEED, { firm: false })) await db.prepare(sql).run();
const env: Env = { DB: db, FILES: { get: async () => null, put: async () => undefined }, SEED_MODE: "1", ...(key ? { NEXUS_API_KEY: key } : {}) };
const app = createApp();
const pending: Promise<unknown>[] = [];
const execution = { waitUntil: (p: Promise<unknown>) => void pending.push(p), passThroughOnException: () => {}, props: {} };

async function call<T = Record<string, unknown>>(at: string, method: string, path: string, body?: unknown, headers: Record<string, string> = {}): Promise<T> {
  const res = await app.request(
    path,
    { method, headers: { "content-type": "application/json", "x-seed-workspace": BASE, "x-seed-clock": at, ...headers }, ...(body === undefined ? {} : { body: JSON.stringify(body) }) },
    env,
    execution,
  );
  const json = (await res.json()) as T;
  if (!res.ok) throw new Error(`${method} ${path} at ${at}: ${res.status} ${JSON.stringify(json).slice(0, 400)}`);
  return json;
}

type Petition = { id: string; text: string };
type ClientState = { judgment: CaseJudgment; result: CaseResult; token?: string; session?: string; addressOnFile?: string | null; petition?: Petition; started?: boolean };
const state = new Map<string, ClientState>();
for (const { clientId } of story) {
  const result = JSON.parse(readFileSync(join(SEED, "cases", `${clientId}.json`), "utf8")) as CaseResult;
  state.set(clientId, { judgment: judgments[clientId]!, result });
}

const steps = story.flatMap((c) => c.steps.map((s, i) => ({ ...s, clientId: c.clientId, i }))).sort((a, b) => Date.parse(a.at) - Date.parse(b.at) || a.i - b.i);
const t0 = performance.now();
let aiSteps = 0;

for (const s of steps) {
  const st = state.get(s.clientId)!;
  const id = s.clientId;
  const say = (msg: string) => console.log(`${s.at.slice(0, 10)}  ${id.padEnd(18)} ${s.do.padEnd(8)} ${msg}`);

  // Before anything else for a client, the lawyer checks the facts read from page images against
  // the pages: confirms the ones that are right and corrects the ones that were misread.
  if (!st.started) {
    st.started = true;
    const truth = JSON.parse(readFileSync(join(FIXTURES, "truth", `${id}.json`), "utf8"));
    const confirmations = Object.entries(confirmationsFor(st.result, truth));
    for (const [k, answer] of confirmations) await call(s.at, "POST", "/api/confirm", { caseId: id, key: k, answer });
    const corrected = confirmations.filter(([, a]) => a.value !== undefined).length;
    if (confirmations.length) say(`confirmed ${confirmations.length - corrected} facts read from page images${corrected ? `, corrected ${corrected}` : ""}`);
  }

  const portal = () => ({ "x-portal-session": st.session! });
  switch (s.do) {
    case "draft": {
      const o = await call<{ source: string; model?: string; checks: { ok: boolean }[] }>(s.at, "POST", `/api/outreach/${id}/draft`);
      aiSteps++;
      say(`${o.source}${o.model ? ` (${o.model})` : ""}, checks ${o.checks.filter((c) => c.ok).length}/${o.checks.length}`);
      break;
    }
    case "send": {
      const r = await call<{ token: string }>(s.at, "POST", `/api/outreach/${id}/send`);
      st.token = r.token;
      say("delivered");
      break;
    }
    case "open":
      await call(s.at, "GET", `/api/portal/${st.token}`);
      say("opened the link");
      break;
    case "verify": {
      const { last } = nameParts(st.judgment.person.name);
      const r = await call<{ session: string; explanation?: { source: string }; addressOnFile?: string | null }>(s.at, "POST", `/api/portal/${st.token}/verify`, { lastName: last, dob: st.judgment.person.dateOfBirth });
      st.session = r.session;
      st.addressOnFile = r.addressOnFile ?? null;
      aiSteps++;
      say(`identity confirmed; explanation ${r.explanation?.source ?? "none"}`);
      break;
    }
    case "yes": {
      // The client keeps the address on file unless the story says they moved; with none on file,
      // they type the one on their intake sheet.
      const truth = JSON.parse(readFileSync(join(FIXTURES, "truth", `${id}.json`), "utf8")) as { facts: { field: string; value: string }[] };
      const address = s.data?.address ?? st.addressOnFile ?? truth.facts.find((f) => f.field === "address_at_arrest" && f.value)?.value;
      if (!address) throw new Error(`${id}: yes at ${s.at}, but there is no mailing address to give`);
      await call(s.at, "POST", `/api/portal/${st.token}/yes`, { address }, portal());
      say(`said yes; mailing address ${address}`);
      break;
    }
    case "pay":
      await call(s.at, "POST", `/api/portal/${st.token}/pay`, {}, portal());
      say("paid");
      break;
    case "petition": {
      const best = st.judgment.best!;
      st.petition = await call<Petition>(s.at, "POST", "/api/petitions", { caseId: id, chargeId: best.chargeId, remedy: best.remedy });
      say(`drafted ${best.remedy} petition`);
      break;
    }
    case "review": {
      const r = await call<Petition & { review?: { model: string; issues: unknown[] } }>(s.at, "POST", `/api/petitions/${st.petition!.id}/review`);
      st.petition = r;
      aiSteps++;
      say(`proofread by ${r.review?.model}: ${r.review?.issues.length ?? 0} issue(s)`);
      break;
    }
    case "attest":
      if (!st.petition!.text.includes(ATTEST_BLANK)) throw new Error(`${id}: attest at ${s.at}, but the petition has nothing to attest`);
      st.petition = await call<Petition>(s.at, "POST", `/api/petitions/${st.petition!.id}/attest`);
      say("attested");
      break;
    case "edit": {
      // The lawyer types what the papers don't give, by the field's label on the forms; a date fills
      // the form's month, day and year boxes. A label already filled from the papers is left alone.
      const { fields } = await call<{ fields: { key: string; label: string; source: string; blank: boolean }[] }>(s.at, "GET", `/api/petitions/${st.petition!.id}/fields`);
      const typed: Record<string, string> = {};
      const already: string[] = [];
      for (const [label, value] of Object.entries(s.data ?? {})) {
        const iso = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value);
        // Forms label a date's boxes "…, month" or "…: month".
        const parts: [string, string][] = iso
          ? [", ", ": "].flatMap((sep): [string, string][] => [[`${label}${sep}month`, String(Number(iso[2]))], [`${label}${sep}day`, String(Number(iso[3]))], [`${label}${sep}year`, iso[1]!]])
          : [[label, value]];
        const named = fields.filter((f) => parts.some(([l]) => l === f.label));
        if (!named.length) {
          const words = label.toLowerCase().split(/\W+/).filter((w) => w.length >= 4);
          const near = [...new Set(fields.map((f) => f.label).filter((l) => words.some((w) => l.toLowerCase().includes(w))))];
          throw new Error(`${id}: edit names "${label}", which no form in the packet has${near.length ? ` (it has ${near.join("; ")})` : ""}`);
        }
        const empty = named.filter((f) => f.source === "empty");
        if (!empty.length) already.push(label);
        for (const f of empty) typed[f.key] = parts.find(([l]) => l === f.label)![1];
      }
      if (Object.keys(typed).length) st.petition = await call<Petition>(s.at, "PUT", `/api/petitions/${st.petition!.id}/fields`, { fields: typed });
      say(`typed ${Object.keys(typed).length} field(s)${already.length ? `; already on the papers: ${already.join(", ")}` : ""}`);
      break;
    }
    case "ready":
      st.petition = await call<Petition>(s.at, "POST", `/api/petitions/${st.petition!.id}/status`, { status: "ready" });
      say("ready to file");
      break;
    case "filed":
      st.petition = await call<Petition>(s.at, "POST", `/api/petitions/${st.petition!.id}/status`, { status: "filed", causeNumber: s.data!.causeNumber });
      say(`filed, cause no. ${s.data!.causeNumber}`);
      break;
    case "hearing":
      st.petition = await call<Petition>(s.at, "POST", `/api/petitions/${st.petition!.id}/status`, { status: "hearing_set", date: s.data!.date });
      say(`hearing set for ${s.data!.date}`);
      break;
    case "granted":
    case "denied":
      st.petition = await call<Petition>(s.at, "POST", `/api/petitions/${st.petition!.id}/status`, { status: s.do, ...(s.data?.note ? { note: s.data.note } : {}) });
      say(s.do);
      break;
  }
}
await Promise.all(pending);

// The lawyer has read everything but the last few days' messages.
const store = await loadStore(db, BASE);
const seen = store.messages.filter((m) => !m.read && Date.parse(m.at) < Date.parse("2026-12-14T00:00:00-06:00")).map((m) => m.id);
if (seen.length) await call("2026-12-16T17:30:00-06:00", "POST", "/api/messages/read", { ids: seen });

const firm = await loadStore(db, BASE);
writeFileSync(out, JSON.stringify(firm, null, 1) + "\n");
const models: Record<string, number> = {};
for (const e of firm.aiEvents) if (e.model) models[e.model] = (models[e.model] ?? 0) + 1;
console.log(
  `\nWrote ${out}: ${story.length} clients, ${steps.length} steps, ${firm.aiEvents.length} AI events (${aiSteps} AI steps) in ${((performance.now() - t0) / 1000).toFixed(1)} s.`,
  `\nModels: ${JSON.stringify(models)}`,
);
