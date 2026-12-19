import { useCallback, useEffect, useRef, useState } from "react";
import { Circle, CircleCheck, Download, ExternalLink, FilePlus2, FileText, LoaderCircle, LockOpen, Save, ShieldCheck, Stamp } from "lucide-react";
import { call, type CaseView, type PacketField, type PacketFields, type Petition } from "../api.ts";
import { chargesOf, dayOf, fmtDay, fmtFull, initials, nameOf, offenseLabel, plural, REMEDY, type Day } from "../lib.ts";
import type { ChargeSummary, Finding } from "@expunction/judge";
import { Content, PAUSED_REASON, PausedReason, Pill, Top, useApp } from "../ui.tsx";
import { ATTEST_BLANK, blanksBlockingReady, CLERK_BLANKS, clerkBlanksIn } from "../../server/blanks.ts";

/** "[assigned by the district clerk]" → "cause number", until the fields load. */
const CLERK_NAMES: Record<string, string> = { [CLERK_BLANKS[0]!]: "cause number", [CLERK_BLANKS[1]!]: "court number" };

const STATUS: Record<Petition["status"], { tone: "grey" | "violet" | "blue" | "amber" | "green" | "pink"; text: string }> = {
  draft: { tone: "grey", text: "In progress" },
  ready: { tone: "violet", text: "Approved" },
  filed: { tone: "blue", text: "Filed" },
  hearing_set: { tone: "amber", text: "Hearing set" },
  granted: { tone: "green", text: "Granted" },
  denied: { tone: "pink", text: "Denied" },
};

const PAID_HOW: Record<string, string> = { in_app_checkout: "Paid", stripe: "Paid", check: "Paid by check", cash: "Paid in cash", waived: "Fee waived" };

/** The blanks the lawyer must fill, once each; the clerk's own blanks are filled at filing and never count. */
const placeholders = (text: string) => [...new Set(blanksBlockingReady(text))];

// ---------- the queue ----------

export type PetTab = "todraft" | "progress" | "approved" | "filed";
const TABS: { id: PetTab; label: string; empty: string }[] = [
  { id: "todraft", label: "To draft", empty: "Nobody is waiting for a petition. Clients show here once they pay or you record a waiver on their case page." },
  { id: "progress", label: "In progress", empty: "No petitions in progress." },
  { id: "approved", label: "Approved", empty: "No approved petitions waiting to be filed." },
  { id: "filed", label: "Filed", empty: "Nothing filed yet." },
];
const inTab = (p: Petition, t: PetTab) => (t === "progress" ? p.status === "draft" : t === "approved" ? p.status === "ready" : t === "filed" ? p.status !== "draft" && p.status !== "ready" : false);

export type DraftRow = { c: CaseView; ch: ChargeSummary; f: Finding; waitingOn?: Day };

/**
 * Who a petition can be started for: clients who paid or have a waiver, one row per eligible result
 * without a petition. A paid client who still waits shows once, with the day they qualify.
 */
export function toDraft(cases: CaseView[]): DraftRow[] {
  const rows: DraftRow[] = [];
  for (const c of cases) {
    if (!c.lead.payment) continue;
    const has = new Set(c.lead.petitions.map((p) => `${p.chargeId}__${p.remedy}`.toLowerCase()));
    const open = chargesOf(c).flatMap((ch) => ch.findings.filter((f) => f.status === "eligible" && !has.has(`${ch.id}__${f.remedy}`.toLowerCase())).map((f) => ({ c, ch, f })));
    rows.push(...open);
    const best = c.judgment.best;
    if (!open.length && !c.lead.petitions.length && best?.status === "waiting" && best.eligibleOn) {
      const ch = chargesOf(c).find((x) => x.id === best.chargeId);
      const f = ch?.findings.find((x) => x.remedy === best.remedy);
      if (ch && f) rows.push({ c, ch, f, waitingOn: best.eligibleOn });
    }
  }
  return rows;
}

/** "#/petitions?tab=approved" */
const tabFromHash = (hash: string): PetTab => {
  const t = new URLSearchParams(hash.split("?")[1] ?? "").get("tab");
  return TABS.some((x) => x.id === t) ? (t as PetTab) : "todraft";
};

export function Petitions({ id }: { id?: string }) {
  const { data } = useApp();
  if (id) {
    const found = data.cases.flatMap((c) => c.lead.petitions.map((p) => ({ c, p }))).find((x) => x.p.id === id);
    if (found) return <Editor c={found.c} p={found.p} />;
  }
  return (
    <>
      <Top title="Petitions" sub="Filled from the verified facts once the client has paid, then approved and signed by you" />
      <Content>
        <PetitionsList initialTab={tabFromHash(location.hash)} />
      </Content>
    </>
  );
}

export function PetitionsList({ initialTab = "todraft" }: { initialTab?: PetTab }) {
  const { data, recheck, paused } = useApp();
  const [tab, setTab] = useState<PetTab>(initialTab);
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const drafts = toDraft(data.cases);
  const petitions = data.cases.flatMap((c) => c.lead.petitions.map((p) => ({ c, p })));
  const count = (t: PetTab) => (t === "todraft" ? drafts.length : petitions.filter((x) => inTab(x.p, t)).length);

  const start = async (r: DraftRow) => {
    const key = `${r.c.caseId}${r.ch.id}${r.f.remedy}`;
    setBusy(key);
    setError(null);
    try {
      const p = await call<Petition>("POST", "/api/petitions", { caseId: r.c.caseId, chargeId: r.ch.id, remedy: r.f.remedy });
      recheck();
      location.hash = `#/petitions/${p.id}`;
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(null);
    }
  };

  return (
    <section className="card">
      <div className="tabs" role="tablist">
        {TABS.map((t) => (
          <button key={t.id} type="button" role="tab" className="tab" aria-selected={tab === t.id} onClick={() => setTab(t.id)}>
            {t.label} <span className="count num">{count(t.id)}</span>
          </button>
        ))}
      </div>
      {error && <p className="err" style={{ padding: "10px 18px 0" }}>{error}</p>}
      <div className="rows">
        {tab === "todraft" &&
          drafts.map((r) => {
            const key = `${r.c.caseId}${r.ch.id}${r.f.remedy}`;
            return (
              <div key={key} className="row">
                <span className="avatar">{initials(nameOf(r.c))}</span>
                <div className="row-main">
                  <a className="row-title" href={`#/cases/${r.c.caseId}`}>
                    {nameOf(r.c)}
                  </a>
                  <div className="row-sub">
                    {REMEDY[r.f.remedy]} · {offenseLabel(r.ch)} · {r.f.rule.cite}
                    {r.waitingOn && ` · qualifies on ${fmtFull(r.waitingOn)}`}
                  </div>
                </div>
                <Pill tone={r.c.lead.payment?.method === "waived" ? "violet" : "green"}>{PAID_HOW[r.c.lead.payment!.method] ?? "Paid"}</Pill>
                <button
                  className="btn primary small"
                  type="button"
                  disabled={!!r.waitingOn || !!busy || paused}
                  title={paused ? PAUSED_REASON : r.waitingOn ? `The petition can be drafted from ${fmtFull(r.waitingOn)}` : "Fill the official forms from the verified facts"}
                  onClick={() => start(r)}
                >
                  {busy === key ? <LoaderCircle size={15} className="spin" /> : <FilePlus2 size={15} />} Start drafting
                </button>
              </div>
            );
          })}
        {tab !== "todraft" &&
          petitions
            .filter(({ p }) => inTab(p, tab))
            .map(({ c, p }) => (
              <a key={p.id} className="row" href={`#/petitions/${p.id}`} style={{ color: "inherit" }}>
                <span className="avatar">{initials(nameOf(c))}</span>
                <div className="row-main">
                  <div className="row-title">{nameOf(c)}</div>
                  <div className="row-sub">
                    {REMEDY[p.remedy]} · {p.cite} · started {fmtDay(dayOf(p.draftedAt))}
                    {p.status === "draft" && ` · ${plural(placeholders(p.text).length, "field")} for you`}
                    {p.status === "draft" && p.review && ` · ${p.review.issues.length ? plural(p.review.issues.length, "issue") + " to look at" : "consistency check clear"}`}
                  </div>
                </div>
                <Pill tone={STATUS[p.status].tone}>{STATUS[p.status].text}</Pill>
              </a>
            ))}
        {count(tab) === 0 && <p className="empty">{TABS.find((t) => t.id === tab)!.empty}</p>}
      </div>
      {tab === "filed" && count(tab) > 0 && (
        <p className="row-sub" style={{ padding: "0 18px 14px" }}>
          Hearings and orders are tracked in the <a href="#/court">Court tracker</a>.
        </p>
      )}
    </section>
  );
}

// ---------- before approval ----------

/** What has to be true before the lawyer approves the petition for filing. */
export function Checklist({ p, forLawyer, attest, busy, onAttest }: { p: Petition; forLawyer: number; attest: boolean; busy: string | null; onAttest: () => void }) {
  const { paused } = useApp();
  const editable = p.status === "draft";
  const item = (ok: boolean, title: string, body?: React.ReactNode, action?: React.ReactNode) => (
    <li className={ok ? "ok" : undefined}>
      {ok ? <CircleCheck size={17} color="#047857" /> : <Circle size={17} color="#9aa1b2" />}
      <div>
        <b>{title}</b>
        {body && <div className="row-sub">{body}</div>}
        {action}
      </div>
    </li>
  );
  const review = p.review;
  return (
    <ul className="checklist">
      {item(forLawyer === 0, forLawyer === 0 ? "No fields left for you" : `${plural(forLawyer, "field")} for you`, forLawyer ? "Fill them in the Fields list below. Each shows where its value came from." : undefined)}
      {(attest || p.attestedAt) &&
        item(
          !attest,
          "Criminal history checked with DPS",
          <>
            A conviction or pending charge elsewhere can bar relief, and the petition states that you checked. Look up the client's full Texas criminal history with DPS, then confirm here;
            this fills in the attestation.
            {p.attestedAt && ` Confirmed ${fmtDay(dayOf(p.attestedAt))}.`}
          </>,
          attest && editable ? (
            <button className="btn small" type="button" disabled={!!busy || paused} title={paused ? PAUSED_REASON : undefined} onClick={onAttest} style={{ marginTop: 6 }}>
              {busy === "attest" ? <LoaderCircle size={15} className="spin" /> : <ShieldCheck size={15} />} I checked it
            </button>
          ) : undefined,
        )}
      {item(
        !!review && review.issues.length === 0,
        "Consistency check",
        busy === "review"
          ? "Checking that names, dates and cause numbers agree across the forms…"
          : !review
            ? "Runs by itself after each save: names, dates and cause numbers must agree across the forms."
            : review.issues.length
              ? `${plural(review.issues.length, "thing")} to look at, from the check after your last save.`
              : "Names, dates and cause numbers agree across the forms.",
        review && review.issues.length > 0 ? (
          <div style={{ marginTop: 6 }}>
            {review.issues.map((i, n) => (
              <div key={n} className="issue">
                <q>{i.quote}</q>
                <b>{i.problem}</b>
                <div className="muted">{i.suggestion}</div>
              </div>
            ))}
          </div>
        ) : undefined,
      )}
    </ul>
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


function Editor({ c, p }: { c: CaseView; p: Petition }) {
  const { recheck, paused } = useApp();
  const [view, setView] = useState<PacketFields | null>(null);
  const [edits, setEdits] = useState<Record<string, string>>({});
  const [showAll, setShowAll] = useState(false);
  const [version, setVersion] = useState(0);
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [confirming, setConfirming] = useState(false);
  const editable = p.status === "draft";
  const url = `/api/petitions/${encodeURIComponent(p.id)}`;

  // The fields load once the page is open; the counts below read the petition's own text until then.
  const load = useCallback(() => {
    call<PacketFields>("GET", `${url}/fields`)
      .then(setView)
      .catch((e: unknown) => setError(e instanceof Error ? e.message : String(e)));
  }, [url]);
  useEffect(load, [load, p.text]);

  const run = useCallback(
    async (label: string, fn: () => Promise<unknown>) => {
      setBusy(label);
      setError(null);
      try {
        await fn();
        recheck();
        setVersion((v) => v + 1);
        return true;
      } catch (e) {
        setError(e instanceof Error ? e.message : String(e));
        return false;
      } finally {
        setBusy(null);
      }
    },
    [recheck],
  );

  // The consistency check runs by itself: on a petition never checked, and after each save (a save clears the old check).
  const checkedText = useRef<string | null>(null);
  useEffect(() => {
    if (!editable || paused || p.review || checkedText.current === p.text) return;
    checkedText.current = p.text;
    void run("review", () => call("POST", `${url}/review`));
  }, [editable, paused, p.review, p.text, run, url]);

  const dirty = Object.keys(edits).length > 0;
  const forLawyer = view?.forLawyer ?? placeholders(p.text).length;
  const attest = p.text.includes(ATTEST_BLANK);
  const clerk = view?.clerk ?? clerkBlanksIn(p.text).map((b) => CLERK_NAMES[b] ?? b);
  const stamp = `v=${version}-${encodeURIComponent(p.text.length.toString(36))}`;
  const packet = `${url}/packet.pdf?${stamp}`;
  const docUrl = (doc: string) => `${url}/forms/${encodeURIComponent(doc)}.pdf?${stamp}`;
  const last = [...p.history].reverse().find((h) => h.status === p.status);

  const save = () =>
    run("save", async () => {
      await call("PUT", `${url}/fields`, { fields: edits });
      setEdits({});
    });

  return (
    <>
      <Top title={`${REMEDY[p.remedy]} petition`} sub={`${nameOf(c)} · ${p.cite}`} back={{ href: "#/petitions", label: "Petitions" }} />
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
                  <h2>Documents</h2>
                  <p>Each form on its own, for e-filing or printing{clerk.length ? `. The clerk fills the ${clerk.join(" and ")}` : ""}.</p>
                </div>
              </div>
              <ul className="doclist">
                {(view?.forms ?? (p.forms ?? []).map((form) => ({ form, title: form }))).map(({ form, title }) => (
                  <li key={form}>
                    <FileText size={16} />
                    <span className="doclist-name">{title}</span>
                    <a className="btn ghost small" href={docUrl(form)} target="_blank" rel="noreferrer">
                      <ExternalLink size={14} /> Open
                    </a>
                    <a className="btn ghost small" href={docUrl(form)} download={`${p.id}-${form.replace("#", "-")}.pdf`}>
                      <Download size={14} /> Download
                    </a>
                  </li>
                ))}
                {view?.exhibits && (
                  <li>
                    <FileText size={16} />
                    <span className="doclist-name">Exhibits: the disposition pages from the case file</span>
                    <a className="btn ghost small" href={docUrl("exhibits")} target="_blank" rel="noreferrer">
                      <ExternalLink size={14} /> Open
                    </a>
                    <a className="btn ghost small" href={docUrl("exhibits")} download={`${p.id}-exhibits.pdf`}>
                      <Download size={14} /> Download
                    </a>
                  </li>
                )}
              </ul>
              <div className="card-body">
                <a className="btn small" href={packet} download={`${p.id}.pdf`}>
                  <Download size={15} /> Download all, as one PDF
                </a>
              </div>
            </section>

            <section className="card" data-tour="petition">
              <div className="card-head">
                <div>
                  <h2>Before approval</h2>
                  <p>{editable ? "Approving locks the fields until you reopen it." : p.status === "ready" ? "Approved and locked." : "Filed with the court."}</p>
                </div>
              </div>
              <div className="card-body">
                <Checklist p={p} forLawyer={forLawyer} attest={attest} busy={busy} onAttest={() => void run("attest", () => call("POST", `${url}/attest`))} />
                <div className="actions" style={{ marginTop: 12 }}>
                  {editable && !confirming && (
                    <button
                      className="btn primary small"
                      type="button"
                      disabled={dirty || !!busy || forLawyer > 0 || paused}
                      title={paused ? PAUSED_REASON : dirty ? "Save your changes first" : forLawyer ? "Fill every field for you first" : "Approve it for filing; the fields lock"}
                      onClick={() => setConfirming(true)}
                    >
                      <Stamp size={15} /> Approve for filing
                    </button>
                  )}
                  {p.status === "ready" && (
                    <>
                      <button className="btn small" type="button" disabled={!!busy || paused} title={paused ? PAUSED_REASON : "Unlock the fields to change them"} onClick={() => void run("reopen", () => call("POST", `${url}/status`, { status: "draft", note: "Reopened" }))}>
                        {busy === "reopen" ? <LoaderCircle size={15} className="spin" /> : <LockOpen size={15} />} Reopen
                      </button>
                      <a className="btn small" href="#/court">
                        Record the filing in the Court tracker
                      </a>
                    </>
                  )}
                  {p.status !== "draft" && p.status !== "ready" && (
                    <a className="btn small" href="#/court">
                      Court tracker
                    </a>
                  )}
                  {paused && <PausedReason />}
                </div>
                {confirming && (
                  <div className="box violet" role="alertdialog" aria-label="Confirm approval">
                    <p style={{ margin: 0 }}>Approve this petition for filing? The fields lock until you reopen it.</p>
                    {p.review && p.review.issues.length > 0 && (
                      <p className="row-sub" style={{ margin: "4px 0 0" }}>
                        The consistency check found {plural(p.review.issues.length, "thing")} to look at; approve only once you have.
                      </p>
                    )}
                    <div className="actions" style={{ marginTop: 10 }}>
                      <button
                        className="btn primary small"
                        type="button"
                        disabled={!!busy || paused}
                        onClick={() => void run("ready", () => call("POST", `${url}/status`, { status: "ready" })).then(() => setConfirming(false))}
                      >
                        {busy === "ready" ? <LoaderCircle size={15} className="spin" /> : <Stamp size={15} />} Approve
                      </button>
                      <button className="btn small" type="button" disabled={!!busy} onClick={() => setConfirming(false)}>
                        Cancel
                      </button>
                    </div>
                  </div>
                )}
                {p.status === "ready" && last && <p className="row-sub">Approved {fmtDay(dayOf(last.at))}. File it through eFileTexas, then record the cause number in the Court tracker.</p>}
                {dirty && <p className="row-sub">Save your changes first.</p>}
                {error && <p className="err">{error}</p>}
              </div>
            </section>
          </div>
        </div>

        <section className="card">
          <div className="card-head">
            <div>
              <h2>Fields</h2>
              <p>
                Every field the forms hold, by form and section.{" "}
                {editable ? "Change any of them; saving draws the forms again and reruns the consistency check." : "Reopen the petition to change them."}
              </p>
            </div>
            <span className="right" style={{ display: "flex", gap: 8, alignItems: "center" }}>
              <label className="row-sub" style={{ display: "flex", gap: 6, alignItems: "center" }}>
                <input type="checkbox" checked={showAll} onChange={(e) => setShowAll(e.target.checked)} /> Show fields that don't apply
              </label>
              {editable && (
                <button className="btn primary small" type="button" disabled={!dirty || !!busy || paused} title={paused ? PAUSED_REASON : undefined} onClick={save}>
                  {busy === "save" ? <LoaderCircle size={15} className="spin" /> : <Save size={15} />} Save draft
                </button>
              )}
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
