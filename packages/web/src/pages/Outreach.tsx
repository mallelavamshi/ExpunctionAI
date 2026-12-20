import { useEffect, useState } from "react";
import { CircleCheck, CircleX, ExternalLink, FilePenLine, LoaderCircle, Mail, Save, Send, X } from "lucide-react";
import { followUpDue, MAX_REMINDERS } from "../../server/followup.ts";
import { call, type BulkResult, type CaseView, type Check, type OutreachTemplateView } from "../api.ts";
import { STAGE_LABEL } from "../homeData.ts";
import { bestOf, dayOf, daysBetween, fmtDay, fmtFull, initials, nameOf, plural, REMEDY, statusPill, type Day } from "../lib.ts";
import { Content, ListRow, PAUSED_REASON, PausedReason, Pill, Top, useApp, useSelection } from "../ui.tsx";

const CHECK_LABEL: Record<string, string> = {
  greets_by_name: "Greets them by first name",
  no_case_details: "Says nothing about the case",
  portal_link: "One private portal link",
  opt_out: "Easy way to opt out",
  signed: "Signed by the lawyer and firm",
  no_promises: "Promises no result",
  length: "Short",
  no_links: "No other links",
  plain_text: "Plain text",
};

export function CheckList({ checks, labels = CHECK_LABEL }: { checks: Check[]; labels?: Record<string, string> }) {
  return (
    <ul className="checks">
      {checks.map((c) => (
        <li key={c.id} title={c.detail}>
          {c.ok ? <CircleCheck size={16} color="#047857" /> : <CircleX size={16} color="#D4351C" />}
          <span>
            {labels[c.id] ?? c.id}
            {!c.ok && <small>{c.detail}</small>}
          </span>
        </li>
      ))}
    </ul>
  );
}

// ---------- which list a client is in ----------

export type OutTab = "ready" | "scheduled" | "followup" | "sent" | "notready";
const TABS: { id: OutTab; label: string; empty: string }[] = [
  { id: "ready", label: "Ready to contact", empty: "Nobody is waiting for a first email. Clients appear here on the day they qualify." },
  { id: "scheduled", label: "Scheduled", empty: "Nobody is waiting for a later date." },
  { id: "followup", label: "Follow-up due", empty: "No reminders are due." },
  { id: "sent", label: "Sent", empty: "Nothing sent yet." },
  { id: "notready", label: "Not ready", empty: "Every client has a result to offer." },
];

/** The client as followUpDue reads them: a payment the firm recorded ends the reminders. */
const followUpLead = (c: CaseView) => ({ ...c.lead, paid: !!c.lead.payment });

/** The five Outreach lists. A client is in at most one (a paid walk-in needs no outreach); Scheduled is soonest first. */
export function outreachTabs(cases: CaseView[], asOf: Day): Record<OutTab, CaseView[]> {
  const tabs: Record<OutTab, CaseView[]> = { ready: [], scheduled: [], followup: [], sent: [], notready: [] };
  for (const c of cases) {
    const status = c.judgment.best?.status;
    if (c.lead.outreach?.sentAt) tabs[followUpDue(followUpLead(c), asOf) ? "followup" : "sent"].push(c);
    else if (c.lead.payment || c.lead.petitions.length) continue;
    else if (status === "eligible") tabs.ready.push(c);
    else if (status === "waiting") tabs.scheduled.push(c);
    else tabs.notready.push(c);
  }
  tabs.scheduled.sort((a, b) => (a.judgment.best?.eligibleOn ?? "").localeCompare(b.judgment.best?.eligibleOn ?? ""));
  return tabs;
}

/** "Anish Bhatt, Tobi Adewale and Rhea Castillo" */
const joinNames = (names: string[]) => (names.length < 2 ? names.join("") : `${names.slice(0, -1).join(", ")} and ${names.at(-1)}`);

/** The question asked before a bulk send, naming every client who would get the email. */
export function bulkConfirmText(names: string[], kind: "first" | "reminder"): string {
  const what = kind === "first" ? "the first email" : "a reminder";
  return `Send ${what} to ${plural(names.length, "client")}: ${joinNames(names)}?`;
}

/** One call for every selected client; the server says, per client, whether it went. */
export const sendBulk = (post: (method: "POST", url: string, body: unknown) => Promise<BulkResult>, caseIds: string[], kind: "first" | "reminder") =>
  post("POST", "/api/outreach/send", { caseIds, kind });

/** The firm's template with this client's first name in it; the link shows as a placeholder until it's sent. */
const fill = (t: { subject: string; body: string }, firstName: string) => ({
  subject: t.subject.replaceAll("{{first_name}}", firstName),
  body: t.body.replaceAll("{{first_name}}", firstName),
});
const showLink = (body: string) => body.replaceAll("{{portal_link}}", "[their private link]");

/** What the hash asks for: `#/outreach?tab=scheduled`, `#/outreach?template=open`, `#/outreach?open=<caseId>`. */
function fromHash(hash: string): { tab: OutTab; template: boolean; open: string | null } {
  const q = new URLSearchParams(hash.split("?")[1] ?? "");
  const wanted = q.get("tab");
  return { tab: TABS.some((t) => t.id === wanted) ? (wanted as OutTab) : "ready", template: q.get("template") === "open", open: q.get("open") };
}

// ---------- the page ----------

export function Outreach() {
  const { data } = useApp();
  const [template, setTemplate] = useState<OutreachTemplateView | null>(null);
  const [error, setError] = useState<string | null>(null);
  const start = fromHash(location.hash);
  useEffect(() => {
    call<OutreachTemplateView>("GET", "/api/outreach/template")
      .then(setTemplate)
      .catch((e: unknown) => setError(e instanceof Error ? e.message : String(e)));
  }, []);
  return (
    <>
      <Top title="Outreach" sub="One email the firm approves, with each client's first name in it. Nothing goes out until you send it" />
      <Content>
        {error && <p className="err">{error}</p>}
        <OutreachBoard cases={data.cases} template={template} onTemplate={setTemplate} initialTab={start.tab} initialTemplate={start.template} initialOpen={start.open} />
      </Content>
    </>
  );
}

export function OutreachBoard({
  cases,
  template,
  onTemplate = () => {},
  initialTab = "ready",
  initialOpen = null,
  initialTemplate = false,
}: {
  cases: CaseView[];
  template: OutreachTemplateView | null;
  onTemplate?: (t: OutreachTemplateView) => void;
  initialTab?: OutTab;
  initialOpen?: string | null;
  initialTemplate?: boolean;
}) {
  const { asOf, recheck, paused } = useApp();
  const [tab, setTab] = useState<OutTab>(initialTab);
  const [open, setOpen] = useState<string | null>(initialOpen);
  const [editing, setEditing] = useState(initialTemplate);
  const [confirming, setConfirming] = useState(false);
  const [busy, setBusy] = useState(false);
  const [report, setReport] = useState<{ sent: number; skipped: { name: string; why: string }[] } | null>(null);
  const tabs = outreachTabs(cases, asOf);
  const shown = tabs[tab];
  const sel = useSelection(shown.map((c) => c.caseId));
  const kind = tab === "ready" ? "first" : tab === "followup" ? "reminder" : null;
  const chosen = shown.filter((c) => sel.selected.has(c.caseId));

  const pick = (t: OutTab) => {
    setTab(t);
    setOpen(null);
    setConfirming(false);
    setReport(null);
  };
  const send = async () => {
    if (!kind) return;
    setBusy(true);
    try {
      const r = await sendBulk(call, chosen.map((c) => c.caseId), kind);
      const name = (id: string) => {
        const c = cases.find((x) => x.caseId === id);
        return c ? nameOf(c) : id;
      };
      setReport({ sent: r.results.filter((x) => x.ok).length, skipped: r.results.filter((x) => !x.ok).map((x) => ({ name: name(x.caseId), why: x.error ?? "Not sent." })) });
      sel.none();
      recheck();
    } catch (e) {
      setReport({ sent: 0, skipped: [{ name: "Nobody was emailed", why: e instanceof Error ? e.message : String(e) }] });
    } finally {
      setBusy(false);
      setConfirming(false);
    }
  };

  return (
    <>
      {editing && <TemplateEditor template={template} onSaved={onTemplate} onClose={() => setEditing(false)} />}
      <section className="card">
        <div className="tabs" role="tablist">
          {TABS.map((t) => (
            <button key={t.id} type="button" role="tab" className="tab" aria-selected={tab === t.id} onClick={() => pick(t.id)}>
              {t.label} <span className="count num">{tabs[t.id].length}</span>
            </button>
          ))}
          {!editing && (
            <button type="button" className="btn small tabs-end" onClick={() => setEditing(true)}>
              <FilePenLine size={15} /> Email template
            </button>
          )}
        </div>

        {kind && shown.length > 0 && (
          <div className="bulkbar">
            <label className="bulk-all">
              <input
                type="checkbox"
                checked={chosen.length === shown.length}
                ref={(el) => {
                  if (el) el.indeterminate = chosen.length > 0 && chosen.length < shown.length;
                }}
                onChange={() => (chosen.length === shown.length ? sel.none() : sel.all())}
              />
              {chosen.length ? `${chosen.length} selected` : "Select all"}
            </label>
            <button
              className="btn primary small"
              type="button"
              disabled={!chosen.length || busy || paused}
              title={paused ? PAUSED_REASON : !chosen.length ? "Tick the clients to send to" : undefined}
              onClick={() => {
                setReport(null);
                setConfirming(true);
              }}
            >
              <Send size={15} /> {kind === "first" ? "Send first email" : "Send reminder"}
              {chosen.length > 0 && ` (${chosen.length})`}
            </button>
            {paused && <PausedReason />}
          </div>
        )}
        {confirming && kind && chosen.length > 0 && (
          <div className="box violet bulk-confirm" role="alertdialog" aria-label="Confirm sending">
            <p style={{ margin: 0 }}>{bulkConfirmText(chosen.map(nameOf), kind)}</p>
            <p className="row-sub" style={{ margin: "4px 0 10px" }}>
              Each gets the firm's {kind === "first" ? "first email" : "reminder"} with their own first name and private link
              {kind === "first" ? ", or the version you edited for them" : ""}.
            </p>
            <div className="actions">
              <button className="btn primary small" type="button" disabled={busy || paused} onClick={send}>
                {busy ? <LoaderCircle size={15} className="spin" /> : <Send size={15} />} Send to {plural(chosen.length, "client")}
              </button>
              <button className="btn small" type="button" disabled={busy} onClick={() => setConfirming(false)}>
                Cancel
              </button>
            </div>
          </div>
        )}
        {report && (
          <div className={`box ${report.skipped.length ? "amber" : "violet"} bulk-confirm`} role="status">
            <div className="box-title">{report.sent ? `Sent to ${plural(report.sent, "client")}.` : "Nothing was sent."}</div>
            {report.skipped.length > 0 && (
              <ul>
                {report.skipped.map((s) => (
                  <li key={s.name}>
                    {s.name}: {s.why}
                  </li>
                ))}
              </ul>
            )}
          </div>
        )}

        <div className="lrows">
          {shown.map((c) => (
            <ListRow
              key={c.caseId}
              id={c.caseId}
              label={nameOf(c)}
              lead={<span className="avatar">{initials(nameOf(c))}</span>}
              title={nameOf(c)}
              sub={rowSub(c, tab)}
              right={<RowRight c={c} tab={tab} asOf={asOf} />}
              open={open === c.caseId}
              onOpen={() => setOpen(open === c.caseId ? null : c.caseId)}
              {...(kind ? { selected: sel.selected.has(c.caseId), onSelect: () => sel.toggle(c.caseId) } : {})}
            >
              <ClientPanel c={c} template={template} />
            </ListRow>
          ))}
          {shown.length === 0 && <p className="empty">{TABS.find((t) => t.id === tab)!.empty}</p>}
        </div>
      </section>
    </>
  );
}

function rowSub(c: CaseView, tab: OutTab): string {
  const best = c.judgment.best;
  const remedy = best ? REMEDY[best.remedy] : "No result";
  const o = c.lead.outreach;
  if (tab === "scheduled") return `${remedy} · qualifies on ${fmtFull(best?.eligibleOn)}`;
  if (o?.sentAt) {
    const reminded = o.reminders?.length ? ` · ${plural(o.reminders.length, "reminder")}` : "";
    return `Emailed ${fmtDay(dayOf(o.sentAt))}${reminded} · ${c.lead.portal?.openedAt ? "opened the link" : "hasn't opened the link"}`;
  }
  if (tab === "notready") return best?.label || "No charge found in the papers";
  return `${remedy} · ${c.lead.email}${o?.source === "edited" ? " · edited for this client" : ""}`;
}

function RowRight({ c, tab, asOf }: { c: CaseView; tab: OutTab; asOf: Day }) {
  if (tab === "scheduled") {
    const on = c.judgment.best?.eligibleOn;
    return on ? <Pill tone="amber">{`In ${plural(daysBetween(asOf, on), "day")}`}</Pill> : null;
  }
  if (tab === "followup") return <Pill tone="amber">Reminder due</Pill>;
  if (tab === "sent") return <Pill tone="green">{STAGE_LABEL[c.lead.stage]}</Pill>;
  const best = bestOf(c);
  const pill = best ? statusPill(best.finding.status, best.finding.eligibleOn, asOf, best.finding.unconfirmed.length) : { tone: "pink" as const, text: "No charge found" };
  return <Pill tone={pill.tone}>{pill.text}</Pill>;
}

// ---------- one client ----------

/** The open row: the email as it will go out, or what has happened since it went, or why nothing can go yet. */
export function ClientPanel({ c, template }: { c: CaseView; template: OutreachTemplateView | null }) {
  const { asOf } = useApp();
  const o = c.lead.outreach;
  const best = c.judgment.best;
  if (o?.sentAt) return <SentPanel c={c} template={template} due={followUpDue(followUpLead(c), asOf)} />;
  if (best?.status === "waiting") {
    return (
      <div className="panel-note">
        <p>
          {c.lead.firstName} qualifies on <b>{fmtFull(best.eligibleOn)}</b>. The first email can go out from that day; until then this client isn't emailed.
        </p>
        <a className="btn small" href={`#/cases/${c.caseId}`}>
          Open the case
        </a>
      </div>
    );
  }
  if (best?.status !== "eligible") {
    const b = bestOf(c);
    const pill = b ? statusPill(b.finding.status, b.finding.eligibleOn, asOf, b.finding.unconfirmed.length) : null;
    return (
      <div className="panel-note">
        <p>{pill ? `${pill.text}. Nothing can be offered until the case has an eligible result.` : "No charge was found in the papers, so there is nothing to offer yet."}</p>
        <a className="btn small" href={`#/cases/${c.caseId}`}>
          Open the case
        </a>
      </div>
    );
  }
  return <FirstEmail c={c} template={template} />;
}

function EmailBox({ subject, body }: { subject: string; body: string }) {
  return (
    <div className="email">
      <div className="email-subject">{subject}</div>
      {showLink(body)}
    </div>
  );
}

function FirstEmail({ c, template }: { c: CaseView; template: OutreachTemplateView | null }) {
  const { recheck, paused } = useApp();
  // Like the server: a version edited for this client goes out as edited; otherwise the firm's current template.
  const saved = c.lead.outreach?.source === "edited" ? c.lead.outreach : null;
  const email = saved ? saved.draft : template ? fill(template.first, c.lead.firstName) : null;
  const checks = saved ? saved.checks : (template?.checks.first ?? []);
  const [editing, setEditing] = useState(false);
  const [subject, setSubject] = useState("");
  const [body, setBody] = useState("");
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  if (!email) return <p className="panel-note">Loading the firm's email…</p>;
  const failed = checks.filter((x) => !x.ok);

  const run = async (label: string, fn: () => Promise<unknown>) => {
    setBusy(label);
    setError(null);
    try {
      await fn();
      return true;
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
      return false;
    } finally {
      setBusy(null);
    }
  };
  const startEdit = () => {
    setSubject(email.subject);
    setBody(email.body);
    setEditing(true);
  };

  if (editing) {
    return (
      <div className="panel-body">
        <label className="field">
          Subject
          <input className="input" value={subject} onChange={(e) => setSubject(e.target.value)} />
        </label>
        <label className="field">
          Email
          <textarea className="textarea" rows={10} value={body} onChange={(e) => setBody(e.target.value)} />
        </label>
        <p className="row-sub" style={{ margin: 0 }}>
          This changes only {c.lead.firstName}'s email. Keep <code>{"{{portal_link}}"}</code> where their private link goes.
        </p>
        <div className="actions">
          <button
            className="btn primary small"
            type="button"
            disabled={!!busy || paused}
            title={paused ? PAUSED_REASON : undefined}
            onClick={async () => {
              if (await run("save", () => call("PUT", `/api/outreach/${c.caseId}`, { subject, body }))) {
                setEditing(false);
                recheck();
              }
            }}
          >
            {busy === "save" ? <LoaderCircle size={15} className="spin" /> : <Save size={15} />} Save and recheck
          </button>
          <button className="btn small" type="button" disabled={!!busy} onClick={() => setEditing(false)}>
            Cancel
          </button>
        </div>
        {error && <p className="err">{error}</p>}
      </div>
    );
  }

  return (
    <div className="panel-body split">
      <div>
        <EmailBox subject={email.subject} body={email.body} />
        <div className="actions" style={{ marginTop: 10 }}>
          <button
            className="btn primary small"
            type="button"
            disabled={failed.length > 0 || !!busy || paused}
            title={paused ? PAUSED_REASON : failed.length ? "Fix the failed checks first" : "Deliver it to the client's mailbox with their private link"}
            onClick={() => run("send", () => call("POST", `/api/outreach/${c.caseId}/send`)).then((ok) => ok && recheck())}
          >
            {busy === "send" ? <LoaderCircle size={15} className="spin" /> : <Send size={15} />} Send this email
          </button>
          <button className="btn small" type="button" disabled={!!busy || paused} title={paused ? PAUSED_REASON : undefined} onClick={startEdit}>
            <FilePenLine size={15} /> Edit for this client
          </button>
          {paused && <PausedReason />}
        </div>
        {error && <p className="err">{error}</p>}
      </div>
      <div className="box plain" style={{ marginTop: 0 }}>
        <div className="box-title" style={{ justifyContent: "space-between" }}>
          <span style={{ display: "inline-flex", gap: 7, alignItems: "center" }}>
            <Mail size={15} /> {checks.length - failed.length} of {checks.length} checks passed
          </span>
          {failed.length ? <Pill tone="pink">Fix before sending</Pill> : <Pill tone="green">Ready to send</Pill>}
        </div>
        <div style={{ margin: "10px 0" }}>
          <CheckList checks={checks} />
        </div>
        <div className="row-sub">{saved ? "Edited for this client" : "The firm's email template"}</div>
      </div>
    </div>
  );
}

function SentPanel({ c, template, due }: { c: CaseView; template: OutreachTemplateView | null; due: boolean }) {
  const { recheck, paused } = useApp();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const o = c.lead.outreach!;
  const p = c.lead.portal;
  const steps: [string, string | undefined][] = [
    ["Emailed", o.sentAt],
    ...(o.reminders ?? []).map((r, i): [string, string] => [i ? "Reminded again" : "Reminded", r.at]),
    ["Opened the link", p?.openedAt],
    ["Confirmed who they are", p?.verifiedAt],
    ["Said yes", p?.saidYesAt],
    ["Paid", p?.paidAt],
  ];
  const reminders = o.reminders?.length ?? 0;
  const reminder = template ? fill(template.reminder, c.lead.firstName) : null;
  const remind = async () => {
    setBusy(true);
    setError(null);
    try {
      const r = await sendBulk(call, [c.caseId], "reminder");
      const bad = r.results.find((x) => !x.ok);
      if (bad) throw new Error(bad.error);
      recheck();
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="panel-body split">
      <div>
        <ol className="timeline">
          {steps
            .filter((s): s is [string, string] => !!s[1])
            .sort((a, b) => a[1].localeCompare(b[1]))
            .map(([what, at]) => (
              <li key={what + at}>
                <b>{what}</b> <span className="muted">{fmtDay(dayOf(at))}</span>
              </li>
            ))}
        </ol>
        <div className="actions" style={{ marginTop: 10 }}>
          <a className="btn small" href={`#/mailbox/${c.caseId}`}>
            <Mail size={14} /> Client's mailbox
          </a>
          {o.token && (
            <a className="btn small" href={`#/portal/${o.token}`} target="_blank" rel="noreferrer">
              <ExternalLink size={14} /> Client's page
            </a>
          )}
          <a className="btn ghost small" href={`#/cases/${c.caseId}`}>
            Open the case
          </a>
        </div>
      </div>
      <div>
        {due && reminder ? (
          <>
            <EmailBox subject={reminder.subject} body={reminder.body} />
            <div className="actions" style={{ marginTop: 10 }}>
              <button
                className="btn primary small"
                type="button"
                disabled={busy || paused}
                title={paused ? PAUSED_REASON : "Send the firm's reminder with the same private link"}
                onClick={remind}
              >
                {busy ? <LoaderCircle size={15} className="spin" /> : <Send size={15} />} Send reminder
              </button>
              <span className="row-sub">
                {reminders} of {MAX_REMINDERS} reminders sent
              </span>
            </div>
            {error && <p className="err">{error}</p>}
          </>
        ) : (
          <p className="row-sub" style={{ margin: 0 }}>
            {p?.saidYesAt
              ? "They said yes, so no reminders go out."
              : reminders >= MAX_REMINDERS
                ? `Reminded ${plural(reminders, "time")}; no more reminders go out.`
                : "A reminder comes due 5 days after an unopened email, or 7 days after they open it without saying yes."}
          </p>
        )}
      </div>
    </div>
  );
}

// ---------- the firm's template ----------

function TemplateEditor({ template, onSaved, onClose }: { template: OutreachTemplateView | null; onSaved: (t: OutreachTemplateView) => void; onClose: () => void }) {
  const { paused } = useApp();
  const [first, setFirst] = useState(template?.first ?? null);
  const [reminder, setReminder] = useState(template?.reminder ?? null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [saved, setSaved] = useState(false);
  if (template && (!first || !reminder)) {
    setFirst(template.first);
    setReminder(template.reminder);
  }
  const dirty = !!template && (JSON.stringify(first) !== JSON.stringify(template.first) || JSON.stringify(reminder) !== JSON.stringify(template.reminder));
  const save = async () => {
    setBusy(true);
    setError(null);
    try {
      onSaved(await call<OutreachTemplateView>("PUT", "/api/outreach/template", { first, reminder }));
      setSaved(true);
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(false);
    }
  };
  return (
    <section className="card" data-tour="outreach-draft">
      <div className="card-head">
        <div>
          <h2>The firm's emails</h2>
          <p>
            Approved once, sent to every client with their first name. <code>{"{{first_name}}"}</code> becomes the client's first name and{" "}
            <code>{"{{portal_link}}"}</code> their private link. Nothing about a case may appear in either.
          </p>
        </div>
        <button className="btn ghost small" type="button" onClick={onClose} aria-label="Close the email template">
          <X size={15} /> Close
        </button>
      </div>
      {!template || !first || !reminder ? (
        <p className="empty">Loading the firm's emails…</p>
      ) : (
        <div className="card-body template-grid">
          {(
            [
              ["First email", first, setFirst, template.checks.first],
              ["Reminder", reminder, setReminder, template.checks.reminder],
            ] as const
          ).map(([label, d, set, checks]) => (
            <div key={label} className="template-col">
              <h3>{label}</h3>
              <label className="field">
                Subject
                <input className="input" value={d.subject} onChange={(e) => set({ ...d, subject: e.target.value })} />
              </label>
              <label className="field">
                Email
                <textarea className="textarea" rows={10} value={d.body} onChange={(e) => set({ ...d, body: e.target.value })} />
              </label>
              <div className="box plain" style={{ marginTop: 0 }}>
                <div className="box-title" style={{ justifyContent: "space-between" }}>
                  <span>
                    {checks.filter((x) => x.ok).length} of {checks.length} checks passed{dirty ? ", as last saved" : ""}
                  </span>
                  {checks.every((x) => x.ok) ? <Pill tone="green">Ready to send</Pill> : <Pill tone="pink">Nothing goes out until fixed</Pill>}
                </div>
                <div style={{ marginTop: 8 }}>
                  <CheckList checks={checks} />
                </div>
              </div>
            </div>
          ))}
          <div className="actions template-actions">
            <button className="btn primary small" type="button" disabled={!dirty || busy || paused} title={paused ? PAUSED_REASON : undefined} onClick={save}>
              {busy ? <LoaderCircle size={15} className="spin" /> : <Save size={15} />} Save and recheck
            </button>
            {saved && !dirty && <span className="row-sub">Saved. Emails sent from now on use this wording.</span>}
            {error && <span className="err">{error}</span>}
          </div>
        </div>
      )}
    </section>
  );
}
