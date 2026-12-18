import { useState } from "react";
import { CircleCheck, CircleX, ExternalLink, LoaderCircle, Mail, RotateCcw, Save, Send, ShieldCheck, Sparkles } from "lucide-react";
import { call, type AppAiEvent, type CaseView, type Check, type Outreach as OutreachRec } from "../api.ts";
import { bestOf, fmtDay, initials, nameOf, plural, REMEDY, statusPill } from "../lib.ts";
import { Content, ModelChip, PAUSED_REASON, PausedReason, Pill, Top, useApp } from "../ui.tsx";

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

type Tab = "ready" | "drafts" | "sent" | "later";
const TABS: Tab[] = ["ready", "drafts", "sent", "later"];

/** The tab the hash asks for (`#/outreach?tab=drafts`), else Ready to contact. */
function initialTab(hash: string): Tab {
  const q = hash.split("?")[1];
  const wanted = q ? new URLSearchParams(q).get("tab") : null;
  return TABS.includes(wanted as Tab) ? (wanted as Tab) : "ready";
}

export function Outreach() {
  const { data } = useApp();
  const [tab, setTab] = useState<Tab>(() => initialTab(location.hash));
  const inTab = (c: CaseView, t: Tab) => {
    const o = c.lead.outreach;
    if (t === "sent") return !!o?.sentAt;
    if (t === "drafts") return !!o && !o.sentAt;
    if (t === "ready") return c.lead.canContact && !o;
    return !c.lead.canContact && !o;
  };
  const tabs: { id: Tab; label: string }[] = [
    { id: "ready", label: "Ready to contact" },
    { id: "drafts", label: "Drafts" },
    { id: "sent", label: "Sent" },
    { id: "later", label: "Not yet" },
  ];
  const shown = data.cases.filter((c) => inTab(c, tab));

  return (
    <>
      <Top title="Outreach" sub="Nexus Auto drafts each first email, code checks it, and you approve it before it goes out" />
      <Content>
        <div className="box violet" style={{ marginTop: 0 }}>
          <div className="box-title">
            <ShieldCheck size={16} /> Private by design
          </div>
          <p style={{ margin: "6px 0 0", lineHeight: 1.55 }}>
            The AI sees only the client's first name and the firm's name, never the case. Then code checks every draft for the cause number, court, county, dates, offense
            words and legal terms before you can send it. The email links to a private page where the client confirms who they are first. Approving delivers the email to
            the client's mailbox in this app.
          </p>
        </div>
        <section className="card">
          <div className="tabs" role="tablist">
            {tabs.map((t) => (
              <button key={t.id} type="button" role="tab" className="tab" aria-selected={tab === t.id} onClick={() => setTab(t.id)}>
                {t.label} <span className="count num">{data.cases.filter((c) => inTab(c, t.id)).length}</span>
              </button>
            ))}
          </div>
          <div className="rows">
            {shown.map((c) => (
              <ClientRow key={c.caseId} c={c} onDrafted={() => setTab("drafts")} />
            ))}
            {shown.length === 0 && (
              <p className="empty">
                {tab === "ready"
                  ? "Nobody is waiting for a first email. Clients appear here once their best result is eligible or waiting."
                  : tab === "drafts"
                    ? "No drafts. Draft one from Ready to contact."
                    : tab === "sent"
                      ? "Nothing sent yet."
                      : "Everyone else is ready."}
              </p>
            )}
          </div>
        </section>
      </Content>
    </>
  );
}

function ClientRow({ c, onDrafted }: { c: CaseView; onDrafted: () => void }) {
  const { data, asOf, recheck, paused } = useApp();
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const best = bestOf(c);
  const pill = best ? statusPill(best.finding.status, best.finding.eligibleOn, asOf, best.finding.unconfirmed.length) : { tone: "pink" as const, text: "No charge found" };
  const o = c.lead.outreach;
  const event = data.firm.aiEvents.find((e) => e.caseId === c.caseId && e.step === "outreach");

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
  const draft = () =>
    run("draft", async () => {
      await call("POST", `/api/outreach/${c.caseId}/draft`);
      onDrafted();
    });

  return (
    <div style={{ borderTop: "1px solid var(--line)" }}>
      <div className="row" style={{ borderTop: "none" }}>
        <span className="avatar">{initials(nameOf(c))}</span>
        <div className="row-main">
          <a className="row-title" href={`#/cases/${c.caseId}`}>
            {nameOf(c)}
          </a>
          <div className="row-sub">
            {best ? REMEDY[best.finding.remedy] : "No result"} · {c.lead.email}
            {o?.sentAt && ` · sent ${fmtDay(o.sentAt.slice(0, 10))}`}
          </div>
        </div>
        <Pill tone={pill.tone}>{pill.text}</Pill>
        {c.lead.canContact && !o && (
          <button className="btn primary small" type="button" disabled={!!busy || paused} title={paused ? PAUSED_REASON : undefined} onClick={draft}>
            {busy === "draft" ? <LoaderCircle size={15} className="spin" /> : <Sparkles size={15} />} Draft with Nexus Auto
          </button>
        )}
        {!c.lead.canContact && !o && <span className="muted" style={{ fontSize: 12.5 }}>Finish the case first</span>}
      </div>
      {error && <p className="err" style={{ margin: "0 18px 12px" }}>{error}</p>}
      {o && <DraftEditor c={c} o={o} event={event} busy={busy} run={run} redraft={draft} />}
    </div>
  );
}

export function DraftEditor({
  c,
  o,
  event,
  busy,
  run,
  redraft,
}: {
  c: CaseView;
  o: OutreachRec;
  event: AppAiEvent | undefined;
  busy: string | null;
  run: (label: string, fn: () => Promise<unknown>) => Promise<void>;
  redraft: () => Promise<void>;
}) {
  const { data, paused } = useApp();
  const [subject, setSubject] = useState(o.draft.subject);
  const [body, setBody] = useState(o.draft.body);
  const [seen, setSeen] = useState(o.draftedAt);
  if (seen !== o.draftedAt) {
    setSeen(o.draftedAt);
    setSubject(o.draft.subject);
    setBody(o.draft.body);
  }
  const dirty = subject !== o.draft.subject || body !== o.draft.body;
  const passed = o.checks.filter((x) => x.ok).length;
  const allOk = passed === o.checks.length;
  const nexus = data.firm?.nexusConfigured;
  const draftsLeft = data.firm?.limits?.draftsLeft;
  const sourceText =
    o.source === "edited"
      ? "Edited by you"
      : o.source === "template"
        ? o.limited
          ? `Template: ${o.limited}`
          : !nexus
            ? "Template: no Nexus key is set, so no AI draft was made."
            : "Fixed template (the AI drafts failed a check)"
        : event?.outcome === "retried"
          ? "Nexus Auto, second draft"
          : "Nexus Auto";
  const draftsLeftText =
    nexus && draftsLeft !== undefined ? (draftsLeft > 0 ? `${plural(draftsLeft, "AI draft")} left today` : "Today's AI drafts are used. They reset at midnight US Central time.") : null;

  if (o.sentAt) {
    return (
      <div style={{ padding: "0 18px 16px 64px" }}>
        <div className="email">
          <div className="email-subject">{o.draft.subject}</div>
          {o.draft.body.replace("{{portal_link}}", "[private portal link]")}
        </div>
        <div className="actions" style={{ marginTop: 10 }}>
          <a className="pill tone-green" href={`#/mailbox/${c.caseId}`} title="Open this client's mailbox">
            <Send size={12} /> Delivered to the client mailbox, {fmtDay(o.sentAt.slice(0, 10))}
          </a>
          {o.token && (
            <a className="btn small" href={`#/portal/${o.token}`} target="_blank" rel="noreferrer">
              <ExternalLink size={14} /> Open the client's page
            </a>
          )}
          <span className="muted" style={{ fontSize: 12.5 }}>
            Stage: {c.lead.stage.replace("_", " ")}
          </span>
        </div>
      </div>
    );
  }

  return (
    <div className="split" style={{ padding: "0 18px 18px 64px" }}>
      <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
        <label className="field">
          Subject
          <input className="input" value={subject} onChange={(e) => setSubject(e.target.value)} />
        </label>
        <label className="field">
          Email
          <textarea className="textarea" rows={11} value={body} onChange={(e) => setBody(e.target.value)} />
        </label>
        <div className="actions">
          <button
            className="btn primary small"
            type="button"
            disabled={!allOk || dirty || !!busy || paused}
            onClick={() => run("send", () => call("POST", `/api/outreach/${c.caseId}/send`))}
            title={paused ? PAUSED_REASON : !allOk ? "Fix the failed checks first" : dirty ? "Save your edits first" : "Approve and deliver it to the client's mailbox"}
          >
            {busy === "send" ? <LoaderCircle size={15} className="spin" /> : <Send size={15} />} Approve and send
          </button>
          <button
            className="btn small"
            type="button"
            disabled={!dirty || !!busy || paused}
            title={paused ? PAUSED_REASON : undefined}
            onClick={() => run("save", () => call("PUT", `/api/outreach/${c.caseId}`, { subject, body }))}
          >
            {busy === "save" ? <LoaderCircle size={15} className="spin" /> : <Save size={15} />} Save and recheck
          </button>
          <button className="btn ghost small" type="button" disabled={!!busy || paused} title={paused ? PAUSED_REASON : undefined} onClick={redraft}>
            {busy === "draft" ? <LoaderCircle size={15} className="spin" /> : <RotateCcw size={15} />} New draft
          </button>
          {draftsLeftText && <span className="row-sub">{draftsLeftText}</span>}
          {paused && <PausedReason />}
        </div>
      </div>
      <div className="box plain" style={{ marginTop: 0 }} data-tour="outreach-draft">
        <div className="box-title" style={{ justifyContent: "space-between" }}>
          <span style={{ display: "inline-flex", gap: 7, alignItems: "center" }}>
            <Mail size={15} /> Checks: {passed} of {o.checks.length} passed
          </span>
          {allOk ? <Pill tone="green">Ready to send</Pill> : <Pill tone="pink">Fix before sending</Pill>}
        </div>
        <div style={{ margin: "10px 0" }}>
          <CheckList checks={o.checks} />
        </div>
        <div className="row-sub" style={{ display: "flex", gap: 8, alignItems: "center", flexWrap: "wrap" }}>
          {sourceText}
          {o.model && <ModelChip model={o.model} />}
          {event && o.source !== "edited" && (
            <span>
              {event.ms} ms · {event.tokensIn + event.tokensOut} tokens
            </span>
          )}
        </div>
        {event?.note && o.source !== "edited" && <p className="row-sub" style={{ margin: "6px 0 0" }}>{event.note}</p>}
        <p className="row-sub" style={{ margin: "8px 0 0" }}>
          {plural(o.checks.length, "check")} run by code, not AI. Editing reruns them.
        </p>
      </div>
    </div>
  );
}
