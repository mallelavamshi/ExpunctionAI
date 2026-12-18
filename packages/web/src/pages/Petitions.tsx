import { useCallback, useEffect, useState } from "react";
import { CircleCheck, Download, ExternalLink, FilePlus2, LoaderCircle, Save, ShieldCheck, Sparkles } from "lucide-react";
import { call, type CaseView, type PacketField, type PacketFields, type Petition } from "../api.ts";
import { dayOf, chargesOf, fmtDay, initials, nameOf, offenseLabel, plural, REMEDY } from "../lib.ts";
import { Content, ModelChip, PAUSED_REASON, PausedReason, Pill, Top, useApp } from "../ui.tsx";
import { ATTEST_BLANK, blanksBlockingReady, CLERK_BLANKS, clerkBlanksIn } from "../../server/blanks.ts";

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

/** Where each value came from, as the small chip beside it says. */
const SOURCE: Record<PacketField["source"], { text: string; hint: string }> = {
  fact: { text: "file", hint: "From a verified or confirmed fact in the case file" },
  directory: { text: "directory", hint: "From the firm directory (Firm settings)" },
  firm: { text: "firm", hint: "The firm's own details" },
  client: { text: "client", hint: "Given by the client on their page" },
  lawyer: { text: "you", hint: "Typed by you" },
  clerk: { text: "clerk", hint: "The clerk assigns it at filing" },
  empty: { text: "empty", hint: "Nothing in the file gives this" },
};

/** "[assigned by the district clerk]" → "cause number", for the summary line. */
const CLERK_NAMES: Record<string, string> = { [CLERK_BLANKS[0]!]: "cause number", [CLERK_BLANKS[1]!]: "court number" };

function Editor({ c, p }: { c: CaseView; p: Petition }) {
  const { data, recheck, paused } = useApp();
  const [view, setView] = useState<PacketFields | null>(null);
  const [edits, setEdits] = useState<Record<string, string>>({});
  const [showAll, setShowAll] = useState(false);
  const [version, setVersion] = useState(0);
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const editable = p.status === "draft" || p.status === "ready";
  const url = `/api/petitions/${encodeURIComponent(p.id)}`;

  // The fields load once the page is open; the counts below read the petition's own text until then.
  const load = useCallback(() => {
    call<PacketFields>("GET", `${url}/fields`)
      .then(setView)
      .catch((e: unknown) => setError(e instanceof Error ? e.message : String(e)));
  }, [url]);
  useEffect(load, [load, p.text]);

  const dirty = Object.keys(edits).length > 0;
  const blanks = placeholders(p.text);
  const clerk = clerkBlanksIn(p.text).map((b) => CLERK_NAMES[b] ?? b);
  const attest = p.text.includes(ATTEST_BLANK);

  const run = async (label: string, fn: () => Promise<unknown>) => {
    setBusy(label);
    setError(null);
    try {
      await fn();
      recheck();
      setVersion((v) => v + 1);
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(null);
    }
  };
  const save = () =>
    run("save", async () => {
      await call("PUT", `${url}/fields`, { fields: edits });
      setEdits({});
    });

  const packet = `${url}/packet.pdf?v=${version}-${encodeURIComponent(p.text.length.toString(36))}`;

  return (
    <>
      <Top title={`${REMEDY[p.remedy]} petition`} sub={`${nameOf(c)} · ${p.cite}`} back={{ href: "#/petitions", label: "Petitions" }}>
        <a className="btn" href={packet} target="_blank" rel="noreferrer">
          <ExternalLink size={16} /> Open
        </a>
        <a className="btn" href={packet} download={`${p.id}.pdf`}>
          <Download size={16} /> Download
        </a>
      </Top>
      <Content>
        <div className="split" style={{ gridTemplateColumns: "minmax(0, 1.3fr) minmax(0, 1fr)" }}>
          <section className="card">
            <div className="card-head">
              <div>
                <h2>Filled forms</h2>
                <p>The official forms, filled from verified facts, the firm directory and the firm. The disposition pages from the case file follow as exhibits.</p>
              </div>
              <span className="right">
                <Pill tone={STATUS[p.status].tone}>{STATUS[p.status].text}</Pill>
              </span>
            </div>
            <div className="card-body">
              <iframe className="packet-frame" src={packet} title={`Filled forms for ${nameOf(c)}`} />
            </div>
          </section>
          <div style={{ display: "flex", flexDirection: "column", gap: 20 }}>
            <section className="card">
              <div className="card-head">
                <div>
                  <h2>Before filing</h2>
                  <p>
                    {blanks.length ? `${plural(blanks.length, "field")} for you` : "No fields left for you"}
                    {clerk.length > 0 && ` · The clerk fills: ${clerk.join(", ")}`}
                  </p>
                </div>
              </div>
              <div className="card-body">
                <div className="actions">
                  {p.status === "draft" && (
                    <button
                      className="btn primary small"
                      type="button"
                      disabled={dirty || !!busy || blanks.length > 0 || paused}
                      title={paused ? PAUSED_REASON : blanks.length ? "Fill every [blank] first" : "Move it to the Court tracker"}
                      onClick={() => run("ready", () => call("POST", `${url}/status`, { status: "ready" }))}
                    >
                      <CircleCheck size={15} /> Mark ready to file
                    </button>
                  )}
                  {attest && editable && (
                    <button
                      className="btn small"
                      type="button"
                      disabled={!!busy || paused}
                      title={paused ? PAUSED_REASON : "Confirm you checked the client's full criminal history with DPS"}
                      onClick={() => run("attest", () => call("POST", `${url}/attest`))}
                    >
                      <ShieldCheck size={15} /> I checked the criminal history
                    </button>
                  )}
                  {p.status !== "draft" && (
                    <a className="btn small" href="#/court">
                      Court tracker
                    </a>
                  )}
                  {paused && <PausedReason />}
                </div>
                {dirty && <p className="row-sub">Save your changes first.</p>}
                {error && <p className="err">{error}</p>}
              </div>
            </section>

            <section className="card" data-tour="petition">
              <div className="card-head">
                <div>
                  <h2>Proofread</h2>
                  <p>Nexus Auto reads every filled value for blanks, mismatched names or dates, and wrong citations. Code drops any issue that doesn't quote the forms.</p>
                </div>
              </div>
              <div className="card-body">
                <button
                  className="btn primary small"
                  type="button"
                  disabled={dirty || !!busy || paused}
                  title={paused ? PAUSED_REASON : undefined}
                  onClick={() => run("review", () => call("POST", `${url}/review`))}
                >
                  {busy === "review" ? <LoaderCircle size={15} className="spin" /> : <Sparkles size={15} />} {p.review ? "Proofread again" : "Proofread with Nexus Auto"}
                </button>
                {dirty && <p className="row-sub">Save your changes first.</p>}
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
                      {p.review.droppedWhy?.cleared ? <Pill tone="grey">{p.review.droppedWhy.cleared} checked and found right, hidden</Pill> : null}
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
          </div>
        </div>

        <section className="card">
          <div className="card-head">
            <div>
              <h2>Fields</h2>
              <p>Every field the forms hold, by form and section. Change any of them; saving draws the forms again. Empty fields marked for you block "ready".</p>
            </div>
            <span className="right" style={{ display: "flex", gap: 8, alignItems: "center" }}>
              <label className="row-sub" style={{ display: "flex", gap: 6, alignItems: "center" }}>
                <input type="checkbox" checked={showAll} onChange={(e) => setShowAll(e.target.checked)} /> Show fields that don't apply
              </label>
              <button className="btn primary small" type="button" disabled={!dirty || !!busy || paused || !editable} title={paused ? PAUSED_REASON : undefined} onClick={save}>
                {busy === "save" ? <LoaderCircle size={15} className="spin" /> : <Save size={15} />} Save changes
              </button>
            </span>
          </div>
          <div className="card-body">
            {!view && !error && <p className="empty">Loading the fields…</p>}
            {view && <FieldGroups view={view} edits={edits} setEdit={(key, value) => setEdits((e) => ({ ...e, [key]: value }))} showAll={showAll} editable={editable && !paused} />}
          </div>
        </section>
      </Content>
    </>
  );
}

/** The fields, grouped by form and then section, each with its value, a source chip and, for facts, the quote on hover. */
function FieldGroups({ view, edits, setEdit, showAll, editable }: { view: PacketFields; edits: Record<string, string>; setEdit: (key: string, value: string) => void; showAll: boolean; editable: boolean }) {
  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 18 }}>
      {view.forms.map(({ form, title }) => {
        const fields = view.fields.filter((f) => f.form === form && (showAll || !f.optional || f.value || edits[f.key] !== undefined));
        const sections = [...new Set(fields.map((f) => f.section))];
        return (
          <div key={form}>
            <h3 style={{ margin: "0 0 8px", fontSize: 14 }}>{title}</h3>
            {sections.map((section) => (
              <div key={section} style={{ marginBottom: 10 }}>
                <div className="row-sub" style={{ fontWeight: 600, margin: "6px 0" }}>
                  {section}
                </div>
                <div className="field-grid">
                  {fields
                    .filter((f) => f.section === section)
                    .map((f) => (
                      <FieldRow key={f.key} f={f} value={edits[f.key] ?? f.value} changed={edits[f.key] !== undefined} setEdit={setEdit} editable={editable} />
                    ))}
                </div>
              </div>
            ))}
          </div>
        );
      })}
    </div>
  );
}

function FieldRow({ f, value, changed, setEdit, editable }: { f: PacketField; value: string; changed: boolean; setEdit: (key: string, value: string) => void; editable: boolean }) {
  const source = changed ? SOURCE.lawyer : SOURCE[f.source];
  const chip = (
    <span className="chip" title={f.quote ? `${source.hint}: "${f.quote}"` : source.hint}>
      {source.text}
    </span>
  );
  if (f.kind === "check") {
    return (
      <label className="field-row" title={f.quote}>
        <input type="checkbox" checked={value === "Yes"} disabled={!editable} onChange={(e) => setEdit(f.key, e.target.checked ? "Yes" : "Off")} />
        <span>{f.label}</span>
        {chip}
      </label>
    );
  }
  const waiting = f.blank && !changed;
  return (
    <label className="field-row">
      <span className={waiting ? "mark" : undefined}>{f.label}</span>
      <input
        className="input"
        value={value}
        placeholder={f.clerk ? "The clerk fills this at filing" : f.kind === "radio" ? "Option number, in printed order" : waiting ? "For you" : ""}
        readOnly={!editable}
        onChange={(e) => setEdit(f.key, e.target.value)}
        title={f.quote ? `"${f.quote}"` : undefined}
        aria-label={f.label}
      />
      {chip}
    </label>
  );
}
