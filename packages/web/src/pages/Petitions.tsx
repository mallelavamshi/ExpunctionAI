import { useState } from "react";
import { CircleCheck, FilePlus2, LoaderCircle, Printer, Save, Sparkles } from "lucide-react";
import { call, type CaseView, type Petition } from "../api.ts";
import { dayOf, chargesOf, fmtDay, initials, nameOf, offenseLabel, plural, REMEDY } from "../lib.ts";
import { Content, ModelChip, PAUSED_REASON, PausedReason, Pill, Top, useApp } from "../ui.tsx";
import { blanksBlockingReady, clerkBlanksIn } from "../../server/blanks.ts";

const STATUS: Record<Petition["status"], { tone: "grey" | "violet" | "blue" | "amber" | "green" | "pink"; text: string }> = {
  draft: { tone: "grey", text: "Draft" },
  ready: { tone: "violet", text: "Ready to file" },
  filed: { tone: "blue", text: "Filed" },
  hearing_set: { tone: "amber", text: "Hearing set" },
  granted: { tone: "green", text: "Granted" },
  denied: { tone: "pink", text: "Denied" },
};

/** The blanks the lawyer must fill, once each; the clerk's own blanks are filled at filing and never count. */
const placeholders = (text: string) => [...new Set(blanksBlockingReady(text))];

export function Petitions({ id }: { id?: string }) {
  const { data } = useApp();
  if (id) {
    const found = data.cases.flatMap((c) => c.lead.petitions.map((p) => ({ c, p }))).find((x) => x.p.id === id);
    if (found) return <Editor c={found.c} p={found.p} />;
  }
  return <List />;
}

function List() {
  const { data, recheck, paused } = useApp();
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const petitions = data.cases.flatMap((c) => c.lead.petitions.map((p) => ({ c, p })));
  const has = new Set(petitions.map((x) => `${x.p.caseId}__${x.p.chargeId}__${x.p.remedy}`));
  /** Every result that is eligible today and has no petition yet; paid clients first. */
  const ready = data.cases
    .flatMap((c) =>
      chargesOf(c).flatMap((ch) => ch.findings.filter((f) => f.status === "eligible" && !has.has(`${c.caseId}__${ch.id}__${f.remedy}`)).map((f) => ({ c, ch, f }))),
    )
    .sort((a, b) => Number(!!b.c.lead.payment) - Number(!!a.c.lead.payment));

  const draft = async (c: CaseView, chargeId: string, remedy: string) => {
    const key = `${c.caseId}${chargeId}${remedy}`;
    setBusy(key);
    setError(null);
    try {
      const p = await call<Petition>("POST", "/api/petitions", { caseId: c.caseId, chargeId, remedy });
      recheck();
      location.hash = `#/petitions/${p.id}`;
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(null);
    }
  };

  return (
    <>
      <Top title="Petitions" sub="Drafted from the verified facts, proofread by Nexus Auto, then checked and signed by you" />
      <Content>
        <section className="card">
          <div className="card-head">
            <div>
              <h2>Ready to draft</h2>
              <p>Results that are eligible today. Paid clients come first.</p>
            </div>
          </div>
          <div className="rows">
            {ready.map(({ c, ch, f }) => (
              <div key={`${c.caseId}${ch.id}${f.remedy}`} className="row">
                <span className="avatar">{initials(nameOf(c))}</span>
                <div className="row-main">
                  <a className="row-title" href={`#/cases/${c.caseId}`}>
                    {nameOf(c)}
                  </a>
                  <div className="row-sub">
                    {REMEDY[f.remedy]} · {offenseLabel(ch)} · {f.rule.cite}
                  </div>
                </div>
                {c.lead.payment ? <Pill tone="green">Paid</Pill> : <Pill tone="grey">Not paid yet</Pill>}
                <button className="btn small" type="button" disabled={!!busy || paused} title={paused ? PAUSED_REASON : undefined} onClick={() => draft(c, ch.id, f.remedy)}>
                  {busy === `${c.caseId}${ch.id}${f.remedy}` ? <LoaderCircle size={15} className="spin" /> : <FilePlus2 size={15} />} Draft petition
                </button>
              </div>
            ))}
            {ready.length === 0 && <p className="empty">Nothing eligible today without a petition.</p>}
          </div>
          {error && <p className="err" style={{ padding: "0 18px 14px" }}>{error}</p>}
        </section>
        <section className="card">
          <div className="card-head">
            <div>
              <h2>Petitions</h2>
              <p>{plural(petitions.length, "petition")}. Filed ones move to the Court tracker.</p>
            </div>
          </div>
          <div className="rows">
            {petitions.map(({ c, p }) => (
              <a key={p.id} className="row" href={`#/petitions/${p.id}`} style={{ color: "inherit" }}>
                <span className="avatar">{initials(nameOf(c))}</span>
                <div className="row-main">
                  <div className="row-title">{nameOf(c)}</div>
                  <div className="row-sub">
                    {REMEDY[p.remedy]} · {p.cite} · drafted {fmtDay(dayOf(p.draftedAt))}
                    {p.review ? ` · proofread, ${plural(p.review.issues.length, "issue")}` : " · not proofread yet"}
                    {` · ${plural(placeholders(p.text).length, "blank")} to fill`}
                  </div>
                </div>
                <Pill tone={STATUS[p.status].tone}>{STATUS[p.status].text}</Pill>
              </a>
            ))}
            {petitions.length === 0 && <p className="empty">No petitions yet.</p>}
          </div>
        </section>
      </Content>
    </>
  );
}

function Editor({ c, p }: { c: CaseView; p: Petition }) {
  const { data, recheck, paused } = useApp();
  const [text, setText] = useState(p.text);
  const [seen, setSeen] = useState(p.text);
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  if (seen !== p.text) {
    setSeen(p.text);
    setText(p.text);
  }
  const dirty = text !== p.text;
  const blanks = placeholders(text);
  const clerk = clerkBlanksIn(text);
  const editable = p.status === "draft" || p.status === "ready";

  const run = async (label: string, fn: () => Promise<unknown>) => {
    setBusy(label);
    setError(null);
    try {
      await fn();
      recheck();
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(null);
    }
  };

  return (
    <>
      <Top title={`${REMEDY[p.remedy]} petition`} sub={`${nameOf(c)} · ${p.cite}`} back={{ href: "#/petitions", label: "Petitions" }}>
        <button className="btn" type="button" onClick={() => window.print()}>
          <Printer size={16} /> Print
        </button>
      </Top>
      <Content>
        <div className="split" style={{ gridTemplateColumns: "minmax(0, 1.5fr) minmax(0, 1fr)" }}>
          <section className="card">
            <div className="card-head no-print">
              <div>
                <h2>Draft</h2>
                <p>Filled from verified facts only. Anything the documents don't give is left in [brackets] for you.</p>
              </div>
              <span className="right">
                <Pill tone={STATUS[p.status].tone}>{STATUS[p.status].text}</Pill>
              </span>
            </div>
            <div className="card-body">
              <textarea className="textarea doc-text no-print" value={text} onChange={(e) => setText(e.target.value)} readOnly={!editable} aria-label="Petition text" />
              <div className="actions no-print" style={{ marginTop: 10 }}>
                <button
                  className="btn small"
                  type="button"
                  disabled={!dirty || !!busy || paused}
                  title={paused ? PAUSED_REASON : undefined}
                  onClick={() => run("save", () => call("PUT", `/api/petitions/${encodeURIComponent(p.id)}`, { text }))}
                >
                  {busy === "save" ? <LoaderCircle size={15} className="spin" /> : <Save size={15} />} Save edits
                </button>
                {p.status === "draft" && (
                  <button
                    className="btn primary small"
                    type="button"
                    disabled={dirty || !!busy || blanks.length > 0 || paused}
                    title={paused ? PAUSED_REASON : blanks.length ? "Fill every [blank] first" : "Move it to the Court tracker"}
                    onClick={() => run("ready", () => call("POST", `/api/petitions/${encodeURIComponent(p.id)}/status`, { status: "ready" }))}
                  >
                    <CircleCheck size={15} /> Mark ready to file
                  </button>
                )}
                {p.status !== "draft" && (
                  <a className="btn small" href="#/court">
                    Court tracker
                  </a>
                )}
                {paused && <PausedReason />}
              </div>
              {error && <p className="err">{error}</p>}
            </div>
          </section>
          <div style={{ display: "flex", flexDirection: "column", gap: 20 }} className="no-print">
            <section className="card" data-tour="petition">
              <div className="card-head">
                <div>
                  <h2>Proofread</h2>
                  <p>Nexus Auto looks for blanks, mismatched names or dates, and wrong citations. Code drops any issue that doesn't quote the draft.</p>
                </div>
              </div>
              <div className="card-body">
                <button
                  className="btn primary small"
                  type="button"
                  disabled={dirty || !!busy || paused}
                  title={paused ? PAUSED_REASON : undefined}
                  onClick={() => run("review", () => call("POST", `/api/petitions/${encodeURIComponent(p.id)}/review`))}
                >
                  {busy === "review" ? <LoaderCircle size={15} className="spin" /> : <Sparkles size={15} />} {p.review ? "Proofread again" : "Proofread with Nexus Auto"}
                </button>
                {dirty && <p className="row-sub">Save your edits first.</p>}
                {paused && <p className="row-sub"><PausedReason /></p>}
                {p.review && (
                  <div style={{ marginTop: 12 }}>
                    <div className="row-sub" style={{ display: "flex", gap: 8, alignItems: "center", flexWrap: "wrap" }}>
                      {plural(p.review.issues.length, "issue")} ·{" "}
                      {p.review.model === "code check" ? (
                        <span>
                          {p.review.limited
                            ? `Only the code checks ran: ${p.review.limited}`
                            : !data.firm?.nexusConfigured
                              ? "Only the code checks ran: no Nexus key is set."
                              : "Only the code checks ran."}
                        </span>
                      ) : (
                        <ModelChip model={p.review.model} />
                      )}
                      {p.review.droppedWhy?.outdatedLaw ? <Pill tone="amber">{p.review.droppedWhy.outdatedLaw} citing repealed Chapter 55 dropped</Pill> : null}
                      {p.review.droppedWhy?.notInDraft ? <Pill tone="amber">{p.review.droppedWhy.notInDraft} not quoting the draft dropped</Pill> : null}
                      {!p.review.droppedWhy && p.review.dropped > 0 && <Pill tone="amber">{p.review.dropped} dropped</Pill>}
                      {p.review.droppedWhy?.blanks ? <Pill tone="grey">{p.review.droppedWhy.blanks} about blanks, listed below</Pill> : null}
                    </div>
                    <div style={{ marginTop: 6 }}>
                      {p.review.issues.map((i, n) => (
                        <div key={n} className="issue">
                          <q>{i.quote}</q>
                          <b>{i.problem}</b>
                          <div className="muted">{i.suggestion}</div>
                        </div>
                      ))}
                      {p.review.issues.length === 0 && <p className="empty" style={{ padding: "8px 0" }}>No issues found.</p>}
                    </div>
                  </div>
                )}
              </div>
            </section>
            <section className="card">
              <div className="card-head">
                <div>
                  <h2>Blanks to fill</h2>
                  <p>{blanks.length ? "These need the client or you. The draft can't be marked ready until they're gone." : "None left for you."}</p>
                </div>
              </div>
              <div className="card-body" style={{ display: "flex", flexWrap: "wrap", gap: 6 }}>
                {blanks.map((b) => (
                  <span key={b} className="mark">
                    {b}
                  </span>
                ))}
                {clerk.length > 0 && (
                  <p className="row-sub" style={{ margin: blanks.length ? "6px 0 0" : 0, flexBasis: "100%" }}>
                    The clerk fills these at filing: {clerk.join(" ")}
                  </p>
                )}
              </div>
            </section>
          </div>
        </div>
        <div className="doc-print print-only" aria-hidden="true">
          {text}
        </div>
      </Content>
    </>
  );
}
