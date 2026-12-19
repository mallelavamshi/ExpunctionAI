import { useState } from "react";
import { FileSearch, Play, RefreshCw, ScanText, Scale, Upload } from "lucide-react";
import type { Finding } from "@expunction/judge";
import type { CaseView } from "../api.ts";
import { Donut, Sparkline, StepChart } from "../charts.tsx";
import { countSeries, STAGE_LABEL, standing, stepSeries, type Upcoming } from "../homeData.ts";
import {
  addDays,
  bucketOf,
  chargesOf,
  fmtDay,
  fmtShort,
  inLibraryTab,
  isClosedModel,
  nameOf,
  offenseLabel,
  plural,
  REMEDY,
  sentence,
  topFinding,
  whenText,
  type Day,
} from "../lib.ts";
import { libraryHref } from "../nav.ts";
import { Content, ModelChip, Top, useApp } from "../ui.tsx";

type Item = { c: CaseView; offense: string; f: Finding };

function collect(cases: CaseView[]) {
  const eligible: Item[] = [];
  const waiting: Item[] = [];
  const todo: Item[] = [];
  for (const c of cases) {
    for (const ch of chargesOf(c)) {
      const offense = offenseLabel(ch);
      for (const f of ch.findings) {
        if (f.status === "eligible") eligible.push({ c, offense, f });
        if (f.status === "waiting") waiting.push({ c, offense, f });
      }
      const top = topFinding(ch);
      if (top && (top.status === "confirm_facts" || top.status === "needs_review" || top.status === "missing_facts")) todo.push({ c, offense, f: top });
    }
  }
  waiting.sort((a, b) => (a.f.eligibleOn ?? "").localeCompare(b.f.eligibleOn ?? ""));
  return { eligible, waiting, todo };
}

function greeting() {
  const h = new Date().getHours();
  return h < 12 ? "Good morning" : h < 18 ? "Good afternoon" : "Good evening";
}

const LEGEND = [
  { id: "now", label: "Eligible now", color: "var(--accent)" },
  { id: "later", label: "Eligible later", color: "#3d6bff" },
  { id: "needs", label: "Needs you", color: "#b45309" },
  { id: "missing", label: "Missing facts", color: "#d4351c" },
  { id: "no", label: "Not eligible", color: "#c3c8d2" },
] as const;

const STAGE_TONE: Record<CaseView["lead"]["stage"], "ok" | "acc" | "later" | "gray"> = {
  new: "ok",
  drafted: "acc",
  contacted: "acc",
  opened: "acc",
  verified: "acc",
  said_yes: "acc",
  paid: "acc",
  drafting: "later",
  filed: "later",
  hearing_set: "later",
  granted: "ok",
  denied: "gray",
};

export function Home() {
  const { data, asOf, recheck, checking } = useApp();
  const { cases } = data;
  const fee = data.firm.fee;
  const { eligible, todo } = collect(cases);
  const [tab, setTab] = useState("overview");

  // Eligible now: distinct clients with an eligible finding, dated by their earliest one.
  const eligibleClients = new Set(eligible.map((i) => i.c.caseId));
  const earliest = new Map<string, Day>();
  for (const { c, f } of eligible) {
    const on = f.eligibleOn;
    if (!on) continue;
    const prev = earliest.get(c.caseId);
    if (!prev || on < prev) earliest.set(c.caseId, on);
  }
  const eligibleSeries = countSeries([...earliest.values()], asOf, 12);
  const eligibleCount = eligibleClients.size;

  // Clients not eligible today whose earliest waiting, confirmation or review result opens after today.
  const upcomingByCase = new Map<string, { c: CaseView; f: Finding }>();
  for (const c of cases) {
    if (eligibleClients.has(c.caseId)) continue;
    let first: Finding | null = null;
    for (const ch of chargesOf(c)) {
      for (const f of ch.findings) {
        if (f.status !== "waiting" && f.status !== "confirm_facts" && f.status !== "needs_review") continue;
        if (!f.eligibleOn || f.eligibleOn <= asOf) continue;
        if (!first || f.eligibleOn < first.eligibleOn!) first = f;
      }
    }
    if (first) upcomingByCase.set(c.caseId, { c, f: first });
  }
  const horizon = addDays(asOf, 90);
  const upcoming: Upcoming[] = [...upcomingByCase.values()]
    .map(({ c, f }) => ({ name: nameOf(c), eligibleOn: f.eligibleOn!, review: f.status !== "waiting" }))
    .filter((u) => u.eligibleOn <= horizon)
    .sort((a, b) => a.eligibleOn.localeCompare(b.eligibleOn));
  const next = upcoming[0];
  const steps = stepSeries(asOf, eligibleCount, upcoming, 90);
  const reviewFirst = upcoming.filter((u) => u.review).length;

  // Needs you: the same clients the Case library shows under Needs you.
  const needsCount = cases.filter((c) => inLibraryTab(c, "needs")).length;
  const toConfirm = new Set(todo.filter((i) => i.f.status === "confirm_facts").map((i) => i.c.caseId));
  const ofLaw = new Set(todo.filter((i) => i.f.status === "needs_review").map((i) => i.c.caseId));
  const needTotal = toConfirm.size + ofLaw.size;
  const questions = `${ofLaw.size} ${ofLaw.size === 1 ? "question" : "questions"} of law`;

  const fees = eligibleCount * fee;
  const feesSeries = eligibleSeries.map((n) => n * fee);
  const openingFees = upcoming.length * fee;

  const st = standing(cases.map((c) => bucketOf(c.judgment.best?.status)));
  const slices = LEGEND.map((l) => ({ label: l.label, value: st[l.id], color: l.color }));

  // AI activity: every case event plus the firm's own AI calls that name a model.
  const caseEvents = cases.flatMap((c) => c.events);
  const firmEvents = data.firm.aiEvents.filter((e) => e.model);
  const totalSteps = caseEvents.length + firmEvents.length;
  const withModel = [...caseEvents, ...firmEvents].filter((e) => e.model);
  const closedSteps = withModel.filter((e) => isClosedModel(e.model)).length;
  const openPct = withModel.length ? Math.round(((withModel.length - closedSteps) / withModel.length) * 100) : 100;
  const latest = cases
    .slice()
    .sort((a, b) => b.readAt.localeCompare(a.readAt))
    .flatMap((c) => c.events.map((e) => ({ c, e })).reverse())
    .slice(0, 3);

  const scrollTo = (id: string) => {
    setTab(id);
    document.getElementById(id)?.scrollIntoView({ behavior: "smooth", block: "start" });
  };
  const tabs = [
    { id: "overview", label: "Overview" },
    { id: "open", label: "Open items", count: todo.length },
    { id: "becoming", label: "Becoming eligible" },
    { id: "eligible", label: "Eligible now" },
    { id: "ai", label: "AI activity" },
  ];

  return (
    <>
      <Top
        title={`${greeting()}, ${data?.firm.firm.lawyer.split(" ")[0] ?? ""}`}
        sub={data ? `${data.firm.firm.name} · ${data.firm.firm.city}` : ""}
        tabs={tabs.map((t) => (
          <button key={t.id} type="button" className={`top-tab${tab === t.id ? " on" : ""}`} onClick={() => scrollTo(t.id)}>
            {t.label}
            {t.count !== undefined && <em className="num">{t.count}</em>}
          </button>
        ))}
      >
        <a className="btn" href="#/import">
          <Upload size={16} /> Import cases
        </a>
        <button className="btn primary" type="button" onClick={recheck} disabled={checking}>
          {checking ? <RefreshCw size={16} className="spin" /> : <Play size={16} />} Run check
        </button>
      </Top>
      <Content>
        <div className="home-grid home-tiles" id="overview" data-tour="home-tiles">
          <section className="panel tile">
            <h3>
              <i style={{ background: "var(--ok)" }} />
              Eligible now
            </h3>
            <div className="big">{eligibleCount}</div>
            <div className="sub">Clients ready to contact</div>
            <Sparkline values={eligibleSeries} color="var(--accent)" />
          </section>
          <section className="panel tile">
            <h3>
              <i style={{ background: "var(--accent-2)" }} />
              Eligible in the next 90 days
            </h3>
            <div className="big">{upcoming.length}</div>
            <div className="sub">{next ? `Next: ${next.name} · ${fmtShort(next.eligibleOn, asOf)}` : "None in the next 90 days"}</div>
            <Sparkline values={steps.map((s) => s.value)} color="var(--accent-2)" step />
          </section>
          <section className="panel tile">
            <h3>
              <i style={{ background: "var(--warn)" }} />
              Needs you
            </h3>
            <div className="big">{needsCount}</div>
            <div className="sub">
              {toConfirm.size} to confirm · {questions}
            </div>
            <div className="need-bar" role="img" aria-label={`${toConfirm.size} to confirm, ${questions}`}>
              <span className="track">
                {toConfirm.size > 0 && <span style={{ width: `${(toConfirm.size / needTotal) * 100}%`, background: "var(--warn)" }} />}
                {ofLaw.size > 0 && <span style={{ width: `${(ofLaw.size / needTotal) * 100}%`, background: "var(--accent-2)" }} />}
              </span>
            </div>
          </section>
          <section className="panel tile">
            <h3>
              <i style={{ background: "var(--accent)" }} />
              Fees at stake
            </h3>
            <div className="big accent">${fees.toLocaleString()}</div>
            <div className="sub">
              {plural(eligibleCount, "eligible client")} × ${fee.toLocaleString()} flat fee
            </div>
            <Sparkline values={feesSeries} color="var(--accent)" />
          </section>
        </div>

        <div className="home-grid">
          <section className="panel" id="becoming" data-tour="home-chart">
            <div className="p-head">
              <h2>Eligible clients, next 90 days</h2>
              <span className="note">From {fmtDay(asOf)}</span>
            </div>
            <div className="chart">
              <StepChart asOf={asOf} steps={steps} days={90} />
              <div className="chart-foot">
                <div>
                  <b className="num">${openingFees.toLocaleString()}</b>
                  <span>Fees opening up in 90 days</span>
                </div>
                <div>
                  <b className="num dark">{upcoming.length}</b>
                  <span>Clients to line up now</span>
                </div>
                <div>
                  <b className="num dark">{reviewFirst}</b>
                  <span>Needs your review first</span>
                </div>
              </div>
            </div>
          </section>

          <section className="panel">
            <div className="p-head">
              <h2>Where your {cases.length} cases stand</h2>
            </div>
            <div className="donut">
              <Donut slices={slices} center={`${st.pctNow}%`} caption="eligible today" />
              <div className="legend">
                {LEGEND.filter((l) => st[l.id] > 0).map((l) => (
                  <a key={l.id} href={libraryHref(l.id)}>
                    <i style={{ background: l.color }} />
                    {l.label}
                    <b className="num">{st[l.id]}</b>
                  </a>
                ))}
              </div>
            </div>
          </section>
        </div>

        <div className="home-grid">
          <section className="panel" id="open">
            <div className="p-head">
              <h2>Open items</h2>
              <span className="tag warn num">{todo.length}</span>
              <span className="note">Nothing reaches a client until you approve it</span>
              <a className="p-link" href="#/library">
                View all
              </a>
            </div>
            {todo.length === 0 ? (
              <div className="empty">Nothing to confirm or decide right now.</div>
            ) : (
              <table className="data">
                <thead>
                  <tr>
                    <th>Client</th>
                    <th>What's needed</th>
                    <th aria-label="Action" />
                  </tr>
                </thead>
                <tbody>
                  {todo.map((item) => (
                    <TodoRow key={`${item.c.caseId}-${item.offense}-${item.f.remedy}`} {...item} />
                  ))}
                </tbody>
              </table>
            )}
          </section>

          <section className="panel" id="ai">
            <div className="p-head">
              <h2>AI activity</h2>
              <span className="tag ok" style={{ marginLeft: "auto" }}>
                {openPct}% open models
              </span>
            </div>
            <div className="ai">
              <div className="ai-meter">
                <b className="num">{totalSteps}</b>
                <span>AI steps so far</span>
              </div>
              <div className="ai-bar" role="img" aria-label={`${openPct}% open models, ${100 - openPct}% Claude`}>
                <span style={{ width: `${openPct}%`, background: "var(--accent-2)" }} />
                <span style={{ width: `${100 - openPct}%`, background: "#c3c8d2" }} />
              </div>
              <ul>
                {latest.map(({ c, e }, i) => (
                  <li key={`${c.caseId}-${i}`}>
                    <span className="ic">{e.step === "classify" ? <ScanText size={16} /> : <FileSearch size={16} />}</span>
                    <div>
                      {e.step === "classify" ? "Sorted" : "Read facts from"} {e.target}
                      <small>
                        {nameOf(c)} · {(e.ms / 1000).toFixed(1)} s
                      </small>
                    </div>
                    <ModelChip model={e.model} />
                  </li>
                ))}
              </ul>
              <div className="ai-code">
                <Scale size={15} /> The eligibility rules run in code: {data.judgedInMs} ms, no AI.
              </div>
            </div>
          </section>
        </div>

        <section className="panel" id="eligible">
          <div className="p-head">
            <h2>Eligible now</h2>
            <span className="note">Every result rests on facts quoted from a court document</span>
            <a className="p-link" href={libraryHref("now")}>
              All {eligibleCount} {eligibleCount === 1 ? "client" : "clients"}
            </a>
          </div>
          {eligible.length === 0 ? (
            <div className="empty">No one is eligible as of {fmtDay(asOf)}.</div>
          ) : (
            <table className="data">
              <thead>
                <tr>
                  <th>Client</th>
                  <th>Charge</th>
                  <th>Remedy</th>
                  <th>Eligible since</th>
                  <th>Rule</th>
                  <th>Status</th>
                </tr>
              </thead>
              <tbody>
                {eligible.map(({ c, offense, f }) => (
                  <tr key={`${c.caseId}-${offense}-${f.remedy}`}>
                    <td className="name">
                      <a href={`#/cases/${c.caseId}`}>{nameOf(c)}</a>
                    </td>
                    <td>{offense}</td>
                    <td>{REMEDY[f.remedy]}</td>
                    <td>{f.eligibleOn ? fmtDay(f.eligibleOn) : "Now"}</td>
                    <td className="mono">{f.rule.cite}</td>
                    <td>
                      <span className={`tag ${STAGE_TONE[c.lead.stage]}`}>{STAGE_LABEL[c.lead.stage]}</span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </section>

        <Funnel />
      </Content>
    </>
  );
}

/** Screened to granted: where every client stands, from the firm's records. */
function Funnel() {
  const { data } = useApp();
  const cs = data.cases;
  const reached = (stages: string[]) => cs.filter((c) => stages.includes(c.lead.stage)).length;
  const after = (i: number) => STAGES.slice(i);
  const rows = [
    { label: "Screened", n: cs.length, href: "#/library" },
    { label: "Have a result to offer", n: cs.filter((c) => c.lead.canContact).length, href: "#/outreach" },
    { label: "Emailed", n: reached(after(2)), href: "#/inbox" },
    { label: "Confirmed identity", n: reached(after(4)), href: "#/leads" },
    { label: "Said yes", n: reached(after(5)), href: "#/leads" },
    { label: "Paid", n: reached(after(6)), href: "#/payments" },
    { label: "Filed in court", n: reached(after(8)), href: "#/court" },
    { label: "Granted", n: reached(["granted"]), href: "#/court" },
  ];
  const max = Math.max(1, rows[0]!.n);
  return (
    <section className="panel">
      <div className="p-head">
        <h2>From file to order</h2>
        <span className="note">Where every client stands. Each step moves by itself as clients act in the portal and you update the court tracker.</span>
      </div>
      <div className="funnel">
        {rows.map((r) => (
          <a key={r.label} className="funnel-row" href={r.href} style={{ color: "inherit" }}>
            <span>{r.label}</span>
            <span className="funnel-bar">
              <span style={{ width: `${(r.n / max) * 100}%`, minWidth: r.n ? 4 : 0 }} />
            </span>
            <b className="num" style={{ textAlign: "right" }}>
              {r.n}
            </b>
          </a>
        ))}
      </div>
    </section>
  );
}

/** Lead stages in order; "denied" counts as filed. */
const STAGES = ["new", "drafted", "contacted", "opened", "verified", "said_yes", "paid", "drafting", "filed", "hearing_set", "granted", "denied"];

function TodoRow({ c, offense, f }: Item) {
  const { asOf } = useApp();
  let title: string;
  let sub: string;
  let action: string;
  if (f.status === "confirm_facts") {
    title = `Confirm ${plural(f.unconfirmed.length, "fact")} read from scans`;
    sub = `${offense} · ${whenText(f, asOf)}`;
    action = "Review";
  } else if (f.status === "needs_review") {
    title = `Your call on ${REMEDY[f.remedy].toLowerCase()}`;
    sub = sentence(f.review[0] ?? offense);
    action = "Decide";
  } else {
    title = `Missing ${f.missing.join(", ")}`;
    sub = `${offense} · find the document that shows it`;
    action = "Open";
  }
  return (
    <tr>
      <td className="name">
        <a href={`#/cases/${c.caseId}`}>{nameOf(c)}</a>
      </td>
      <td>
        {title}
        <span className="sub">{sub}</span>
      </td>
      <td className="act-cell">
        <a className="act" href={`#/cases/${c.caseId}`}>
          {action}
        </a>
      </td>
    </tr>
  );
}
