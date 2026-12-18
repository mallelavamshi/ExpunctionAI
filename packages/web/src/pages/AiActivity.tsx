import { Fragment, useState } from "react";
import { Cpu, FileSearch, Gauge, Mail, MessageSquareText, ScanText, ShieldCheck, SpellCheck } from "lucide-react";
import type { AppAiEvent } from "../api.ts";
import { dayOf, fmtShort, isClosedModel, plural, nameOf } from "../lib.ts";
import { Content, ModelChip, Pill, Top, useApp } from "../ui.tsx";

type Row = {
  id: string;
  at: string;
  caseId: string;
  step: AppAiEvent["step"];
  target: string;
  model: string;
  ms: number;
  tokens: number;
  attempts: number;
  app?: AppAiEvent;
};

const STEP: Record<AppAiEvent["step"], { label: string; icon: typeof Cpu; bg: string; fg: string; checked: string }> = {
  classify: { label: "Sort a page", icon: ScanText, bg: "#E3F6F2", fg: "#0B9F8A", checked: "page types are checked by the reader's segment rules" },
  extract: { label: "Read facts", icon: FileSearch, bg: "#E2F3FE", fg: "#0369A1", checked: "every quote is checked against the page text" },
  outreach: { label: "Draft first email", icon: Mail, bg: "#FFF3DC", fg: "#B45309", checked: "9 privacy and tone checks before you can send" },
  explain: { label: "Explain to client", icon: MessageSquareText, bg: "#E3F8EF", fg: "#047857", checked: "remedy, date, no promises, length checked" },
  review: { label: "Proofread petition", icon: SpellCheck, bg: "#FDE9E5", fg: "#D4351C", checked: "issues that misquote the draft or cite the repealed Chapter 55 are dropped" },
};

const OUTCOME: Record<AppAiEvent["outcome"], { tone: "green" | "amber" | "pink" | "violet"; text: string }> = {
  used: { tone: "green", text: "Passed checks" },
  retried: { tone: "violet", text: "Passed on retry" },
  fallback: { tone: "amber", text: "Failed; template used" },
  dropped_some: { tone: "amber", text: "Made-up issues dropped" },
  failed: { tone: "pink", text: "Call failed" },
};

export function AiActivity() {
  const { data, asOf } = useApp();
  const [filter, setFilter] = useState<"all" | "reader" | "app">("all");
  const [open, setOpen] = useState<string | null>(null);
  const byCase = new Map(data.cases.map((c) => [c.caseId, c]));

  const reader: Row[] = data.cases.flatMap((c) =>
    c.events.map((e, i) => ({ id: `${c.caseId}-${i}`, at: c.readAt, caseId: c.caseId, step: e.step, target: e.target, model: e.model, ms: e.ms, tokens: e.tokensIn + e.tokensOut, attempts: e.attempts })),
  );
  const app: Row[] = data.firm.aiEvents.map((e) => ({ id: e.id, at: e.at, caseId: e.caseId, step: e.step, target: e.target, model: e.model, ms: e.ms, tokens: e.tokensIn + e.tokensOut, attempts: e.attempts, app: e }));
  const all = [...app, ...reader].sort((a, b) => b.at.localeCompare(a.at));
  const rows = filter === "all" ? all : filter === "app" ? app : reader;
  const withModel = all.filter((r) => r.model);

  const models = new Map<string, number>();
  for (const r of withModel) models.set(r.model, (models.get(r.model) ?? 0) + 1);
  const open_ = withModel.filter((r) => !isClosedModel(r.model)).length;
  const avgMs = withModel.length ? Math.round(withModel.reduce((n, r) => n + r.ms, 0) / withModel.length) : 0;
  const tokens = all.reduce((n, r) => n + r.tokens, 0);
  const caught = data.firm.aiEvents.filter((e) => e.outcome !== "used").length;

  const kpis = [
    { label: "AI calls", value: all.length.toLocaleString(), sub: `${reader.length} reading documents, ${app.length} drafting or proofreading`, icon: Cpu, bg: "#E3F6F2", fg: "#0B9F8A" },
    { label: "On open models", value: withModel.length ? `${Math.round((open_ / withModel.length) * 100)}%` : "-", sub: "no Anthropic key is ever sent", icon: ShieldCheck, bg: "#E3F8EF", fg: "#047857" },
    { label: "Average time", value: `${(avgMs / 1000).toFixed(1)} s`, sub: `${tokens.toLocaleString()} tokens in all`, icon: Gauge, bg: "#E2F3FE", fg: "#0369A1" },
    { label: "Caught by checks", value: caught, sub: caught ? "drafts retried, replaced or trimmed" : "every draft passed so far", icon: SpellCheck, bg: "#FFF3DC", fg: "#B45309" },
  ];

  return (
    <>
      <Top title="AI activity" sub="Every Nexus Auto call: which model served it, how long it took, and what code checked" />
      <Content>
        <div className="grid-kpi">
          {kpis.map((k) => (
            <div key={k.label} className="card kpi">
              <div className="kpi-top">
                {k.label}
                <span className="kpi-icon" style={{ background: k.bg }}>
                  <k.icon size={17} color={k.fg} />
                </span>
              </div>
              <div className="kpi-value">{k.value}</div>
              <p>{k.sub}</p>
            </div>
          ))}
        </div>
        <div className="grid-2">
          <section className="card">
            <div className="card-head">
              <div>
                <h2>What the AI does</h2>
                <p>Nexus Auto (model "auto") picks a model for each call. AI never decides eligibility: the rules are code.</p>
              </div>
            </div>
            <div className="rows">
              {(Object.keys(STEP) as AppAiEvent["step"][]).map((s) => {
                const n = all.filter((r) => r.step === s).length;
                const st = STEP[s];
                return (
                  <div key={s} className="row">
                    <span className="row-icon" style={{ background: st.bg }}>
                      <st.icon size={16} color={st.fg} />
                    </span>
                    <div className="row-main">
                      <div className="row-title">{st.label}</div>
                      <div className="row-sub">{st.checked}</div>
                    </div>
                    <span className="num" style={{ fontWeight: 700 }}>
                      {n}
                    </span>
                  </div>
                );
              })}
            </div>
          </section>
          <section className="card">
            <div className="card-head">
              <div>
                <h2>Models Nexus Auto chose</h2>
                <p>{plural(models.size, "model")} across {plural(withModel.length, "call")}.</p>
              </div>
            </div>
            <div className="card-body" style={{ display: "flex", flexDirection: "column", gap: 12 }}>
              {[...models.entries()]
                .sort((a, b) => b[1] - a[1])
                .map(([m, n]) => (
                  <div key={m}>
                    <div style={{ display: "flex", justifyContent: "space-between", fontSize: 13, marginBottom: 5 }}>
                      <ModelChip model={m} />
                      <span className="num muted">
                        {n} · {Math.round((n / withModel.length) * 100)}%
                      </span>
                    </div>
                    <div className="bar">
                      <span style={{ width: `${(n / withModel.length) * 100}%`, background: isClosedModel(m) ? "#087A6A" : "#10B981" }} />
                    </div>
                  </div>
                ))}
            </div>
          </section>
        </div>
        <section className="card" data-tour="ai-log">
          <div className="tabs" role="tablist">
            {(
              [
                ["all", "All calls", all.length],
                ["app", "Drafting and proofreading", app.length],
                ["reader", "Reading documents", reader.length],
              ] as const
            ).map(([id, label, n]) => (
              <button key={id} type="button" role="tab" className="tab" aria-selected={filter === id} onClick={() => setFilter(id)}>
                {label} <span className="count num">{n}</span>
              </button>
            ))}
          </div>
          <div className="table-wrap">
            <table className="t">
              <thead>
                <tr>
                  <th>When</th>
                  <th>Step</th>
                  <th>Client</th>
                  <th>Model</th>
                  <th>Time</th>
                  <th>Tokens</th>
                  <th>Checks</th>
                </tr>
              </thead>
              <tbody>
                {rows.slice(0, 200).map((r) => {
                  const st = STEP[r.step];
                  const c = byCase.get(r.caseId);
                  const isOpen = open === r.id;
                  return (
                    <Fragment key={r.id}>
                      <tr onClick={() => r.app?.rejected && setOpen(isOpen ? null : r.id)} style={{ cursor: r.app?.rejected ? "pointer" : "default" }}>
                        <td className="num">{fmtShort(dayOf(r.at), asOf)}</td>
                        <td>
                          {st.label}
                          <span className="cell-sub">{r.target}</span>
                        </td>
                        <td>{c ? <a href={`#/cases/${c.caseId}`}>{nameOf(c)}</a> : r.caseId}</td>
                        <td>{r.model ? <ModelChip model={r.model} /> : <span className="muted">none</span>}</td>
                        <td className="num">{(r.ms / 1000).toFixed(1)} s</td>
                        <td className="num">{r.tokens.toLocaleString()}</td>
                        <td>
                          {r.app ? (
                            <>
                              <Pill tone={OUTCOME[r.app.outcome].tone}>{OUTCOME[r.app.outcome].text}</Pill>
                              {r.app.rejected && <span className="cell-sub">{isOpen ? "Hide" : "Show"} what was caught</span>}
                            </>
                          ) : (
                            <span className="muted">{r.step === "extract" ? "quotes checked" : "-"}</span>
                          )}
                        </td>
                      </tr>
                      {isOpen && r.app?.rejected && (
                        <tr>
                          <td colSpan={7} style={{ background: "#FFFAF0" }}>
                            {r.app.rejected.map((x, i) => (
                              <div key={i} style={{ marginBottom: 10 }}>
                                <b style={{ fontSize: 13 }}>
                                  Draft {i + 1} failed: {x.failed.join(", ")}
                                </b>
                                <div className="email" style={{ marginTop: 6, background: "#fff" }}>
                                  {x.text}
                                </div>
                              </div>
                            ))}
                          </td>
                        </tr>
                      )}
                    </Fragment>
                  );
                })}
              </tbody>
            </table>
          </div>
          <div className="table-foot">
            <span>
              Showing {Math.min(rows.length, 200)} of {rows.length}
            </span>
            <span>Model names as Nexus Auto reported them. Times and tokens include any retry.</span>
          </div>
        </section>
      </Content>
    </>
  );
}
