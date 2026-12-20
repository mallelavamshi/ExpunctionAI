import { useState } from "react";
import { Check, ChevronRight, CircleCheck, CircleDollarSign, ClipboardList, Clock, ExternalLink, FilePlus2, FileText, Info, ListChecks, LoaderCircle, Mail, Scale, ScanText, TriangleAlert, Undo2, X } from "lucide-react";
import type { ChargeSummary, FactRef, Finding } from "@expunction/judge";
import { call, fileUrl, type CaseView, type KeyedFact, type Petition } from "../api.ts";
import { dayOf, bestOf, chargesOf, DOC, FIELD, fieldValue, fmtDay, fmtFull, maskQuote, nameOf, offenseLabel, plural, prettyDates, relative, REMEDY, sentence, statusPill, TRACK, whenText, type Tone } from "../lib.ts";
import { Content, PAUSED_REASON, PausedReason, Pill, Top, useApp, type AppState } from "../ui.tsx";

const HERO: Record<Tone, { bg: string; fg: string }> = {
  green: { bg: "#E3F8EF", fg: "#047857" },
  violet: { bg: "#E3F6F2", fg: "#0B9F8A" },
  blue: { bg: "#E2F3FE", fg: "#0369A1" },
  amber: { bg: "#FFF3DC", fg: "#B45309" },
  pink: { bg: "#FDE9E5", fg: "#D4351C" },
  grey: { bg: "#F0F1F6", fg: "#4A5068" },
};

/** The one thing to do next for this client, from where they stand. Null when there is nothing to offer them. */
export type CaseAction = { kind: "contact" | "scheduled" | "paid_later" | "waiting" | "payment" | "draft" | "open"; label: string; href?: string };

export function topAction(c: CaseView): CaseAction | null {
  const petition = c.lead.petitions.find((p) => p.status === "draft" || p.status === "ready") ?? c.lead.petitions[0];
  if (petition) {
    const href = `#/petitions/${encodeURIComponent(petition.id)}`;
    return petition.status === "draft" || petition.status === "ready" ? { kind: "open", label: "Open draft", href } : { kind: "open", label: "Open petition", href };
  }
  const best = c.judgment.best;
  if (best?.status === "waiting" && best.eligibleOn) {
    return c.lead.payment ? { kind: "paid_later", label: `Drafting opens ${fmtFull(best.eligibleOn)}` } : { kind: "scheduled", label: `Scheduled for ${fmtFull(best.eligibleOn)}` };
  }
  if (best?.status !== "eligible") return null;
  if (c.lead.payment) return { kind: "draft", label: "Start drafting" };
  if (c.lead.stage === "said_yes") return { kind: "payment", label: "Record payment" };
  if (c.lead.stage === "new" || c.lead.stage === "drafted") return { kind: "contact", label: "Contact", href: `#/outreach?tab=ready&open=${encodeURIComponent(c.caseId)}` };
  return { kind: "waiting", label: "Waiting for the client" };
}

const WHY: Partial<Record<CaseAction["kind"], string>> = {
  scheduled: "The client is emailed once they qualify. Find them under Outreach, Scheduled.",
  paid_later: "Paid. The petition can be drafted on the day the client qualifies.",
  waiting: "The client has the email and their private link; the case moves on its own when they act.",
};

/** The result to show beside a charge: the closest to being filed. */
const RANK: Record<string, number> = { eligible: 0, confirm_facts: 1, waiting: 2, needs_review: 3, missing_facts: 4, not_eligible: 5 };
const chargeResult = (ch: ChargeSummary): Finding | undefined => [...ch.findings].sort((a, b) => (RANK[a.status] ?? 9) - (RANK[b.status] ?? 9))[0];

export function CasePage({ caseId, initialCharge = null, initialDoc = null }: { caseId: string; initialCharge?: string | null; initialDoc?: string | null }) {
  const { data, asOf, recheck, paused } = useApp();
  const [picked, setPicked] = useState<string | null>(initialCharge);
  const [paying, setPaying] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const c = data.cases.find((x) => x.caseId === caseId);
  if (!c) {
    return (
      <>
        <Top title="Case not found" back={{ href: "#/library", label: "Case library" }} />
        <Content>
          <div className="card empty">There is no reader output for “{caseId}”.</div>
        </Content>
      </>
    );
  }
  const j = c.judgment;
  const charges = chargesOf(c);
  const best = bestOf(c);
  const pill = best && statusPill(best.finding.status, best.finding.eligibleOn, asOf, best.finding.unconfirmed.length);
  const tone = HERO[pill?.tone ?? "pink"];
  const action = topAction(c);
  const canPay = !c.lead.payment && !c.lead.petitions.length && (j.best?.status === "eligible" || j.best?.status === "waiting");
  const selected = charges.find((ch) => ch.id === picked) ?? null;

  const startDrafting = async () => {
    if (!j.best) return;
    setBusy(true);
    setError(null);
    try {
      const p = await call<Petition>("POST", "/api/petitions", { caseId: c.caseId, chargeId: j.best.chargeId, remedy: j.best.remedy });
      recheck();
      location.hash = `#/petitions/${encodeURIComponent(p.id)}`;
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(false);
    }
  };

  return (
    <>
      <Top
        back={{ href: "#/library", label: "Case library" }}
        title={nameOf(c)}
        sub={`Born ${fmtDay(j.person.dateOfBirth)} · ${plural(j.arrests.length, "arrest")} · ${plural(charges.length, "charge")} · ${plural(c.files.length, "document")}`}
      >
        <a className="btn" href={`#/reports/${c.caseId}`}>
          <ClipboardList size={16} /> Screening report
        </a>
        {canPay && action?.kind !== "payment" && (
          <button className="btn" type="button" disabled={paused} title={paused ? PAUSED_REASON : "Record a check, cash or a fee waiver"} onClick={() => setPaying(true)}>
            <CircleDollarSign size={16} /> Record payment
          </button>
        )}
        {action?.href && (
          <a className="btn primary" href={action.href}>
            {action.kind === "contact" ? <Mail size={16} /> : <FileText size={16} />} {action.label}
          </a>
        )}
        {action?.kind === "payment" && (
          <button className="btn primary" type="button" disabled={paused} title={paused ? PAUSED_REASON : "Record a check, cash or a fee waiver"} onClick={() => setPaying(true)}>
            <CircleDollarSign size={16} /> {action.label}
          </button>
        )}
        {action?.kind === "draft" && (
          <button className="btn primary" type="button" disabled={busy || paused} title={paused ? PAUSED_REASON : "Fill the official forms from the verified facts"} onClick={startDrafting}>
            {busy ? <LoaderCircle size={16} className="spin" /> : <FilePlus2 size={16} />} {action.label}
          </button>
        )}
        {(action?.kind === "scheduled" || action?.kind === "waiting") && (
          <button className="btn" type="button" disabled title={WHY[action.kind]}>
            <Clock size={16} /> {action.label}
          </button>
        )}
      </Top>
      <Content>
        {paying && <RecordPayment c={c} onClose={() => setPaying(false)} />}
        {error && <p className="err">{error}</p>}
        <section className="card hero">
          <span className="hero-icon" style={{ background: tone.bg }}>
            {best?.finding.status === "eligible" ? (
              <CircleCheck size={24} color={tone.fg} />
            ) : best?.finding.status === "waiting" ? (
              <Clock size={24} color={tone.fg} />
            ) : (
              <TriangleAlert size={24} color={tone.fg} />
            )}
          </span>
          <div style={{ minWidth: 0 }}>
            {best ? (
              <>
                <h2>
                  {REMEDY[best.finding.remedy]} · {whenText(best.finding, asOf)}
                </h2>
                <p>
                  {best.finding.rule.title} · {offenseLabel(best.charge)} <span className="chip">{best.finding.rule.cite}</span>
                </p>
              </>
            ) : (
              <>
                <h2>No charge found in these documents</h2>
                <p>Upload the court order or the booking record for this client.</p>
              </>
            )}
          </div>
          <div className="hero-side">
            {j.nextCheckAt ? (
              <>
                Next change on its own
                <b>
                  {fmtDay(j.nextCheckAt)} · {relative(asOf, j.nextCheckAt)}
                </b>
              </>
            ) : (
              <>
                Judged as of
                <b>{fmtDay(asOf)}</b>
              </>
            )}
          </div>
        </section>

        <div className="grid-2">
          <div style={{ display: "flex", flexDirection: "column", gap: 16 }}>
            {charges.length > 0 && (
              <section className="card">
                <div className="card-head">
                  <div>
                    <h2>Charges</h2>
                    <p>Pick a charge to see its result, why, and the documents it came from.</p>
                  </div>
                </div>
                <div className="charges">
                  {j.arrests.map((a) => (
                    <div key={a.id}>
                      <div className="arrest-head">
                        Arrest {a.arrestDate ? fmtDay(a.arrestDate) : "(date not found)"}
                        {a.agency ? ` · ${sentence(a.agency)}` : ""}
                      </div>
                      {a.charges.map((ch) => {
                        const r = chargeResult(ch);
                        const rp = r && statusPill(r.status, r.eligibleOn, asOf, r.unconfirmed.length);
                        const on = ch.id === picked;
                        return (
                          <div key={ch.id} className={`charge-item${on ? " open" : ""}`}>
                            <button type="button" className={`charge-row${on ? " selected" : ""}`} aria-expanded={on} onClick={() => setPicked(on ? null : ch.id)}>
                              <ChevronRight size={15} className="charge-chev" />
                              <span className="charge-main">
                                <b>{offenseLabel(ch)}</b>
                                <small>
                                  {[ch.causeNumber && `Cause ${ch.causeNumber}`, TRACK[ch.ended] + (ch.endedOn ? ` ${fmtDay(ch.endedOn)}` : ""), ch.county && `${sentence(ch.county).replace(/\s+county$/i, "")} County`].filter(Boolean).join(" · ")}
                                </small>
                              </span>
                              {rp ? (
                                <Pill tone={rp.tone}>
                                  {REMEDY[r!.remedy]}: {rp.text}
                                </Pill>
                              ) : (
                                <Pill tone="grey">No remedy for this outcome</Pill>
                              )}
                            </button>
                            {on && (
                              <div className="charge-detail">
                                <p className="row-sub" style={{ margin: "0 0 4px", whiteSpace: "normal" }}>
                                  {[ch.court && sentence(ch.court), ch.statute, ch.offenseDate && `Offense ${fmtDay(ch.offenseDate)}`].filter(Boolean).join(" · ")}
                                </p>
                                {ch.findings.length === 0 && <div className="finding muted">No remedy applies to this outcome.</div>}
                                {ch.findings.map((f) => (
                                  <FindingBlock key={f.remedy} c={c} f={f} />
                                ))}
                              </div>
                            )}
                          </div>
                        );
                      })}
                    </div>
                  ))}
                </div>
              </section>
            )}
            <p className="notice">
              <Info size={16} style={{ flex: "0 0 16px", marginTop: 1 }} />
              <span>
                {data.notice} Your confirmations are saved with the firm's records and apply every time the case is checked.
              </span>
            </p>
          </div>

          <div style={{ display: "flex", flexDirection: "column", gap: 16 }}>
            <CouldntRead c={c} />
            <Documents c={c} charge={selected} hasCharges={charges.length > 0} initialDoc={initialDoc} />
            <HowRead c={c} />
          </div>
        </div>
      </Content>
    </>
  );
}

type Method = "check" | "cash" | "waived";
const METHODS: { id: Method; label: string }[] = [
  { id: "check", label: "Check" },
  { id: "cash", label: "Cash" },
  { id: "waived", label: "Fee waived" },
];

/** Records a payment made outside the client's private link: a check, cash, or a fee waiver. */
export function RecordPayment({ c, onClose }: { c: CaseView; onClose: () => void }) {
  const { data, recheck, paused } = useApp();
  const [method, setMethod] = useState<Method>("check");
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const fee = data.firm.fee ? `$${data.firm.fee.toLocaleString("en-US")}` : "the flat fee";
  const save = async () => {
    setBusy(true);
    setError(null);
    try {
      await call("POST", "/api/payments", { caseId: c.caseId, method, ...(note.trim() ? { note: note.trim() } : {}) });
      recheck();
      onClose();
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(false);
    }
  };
  return (
    <section className="card pay-dialog" role="dialog" aria-label={`Record a payment from ${nameOf(c)}`}>
      <div className="card-head">
        <div>
          <h2>Record a payment from {nameOf(c)}</h2>
          <p>For a fee paid outside the client's private link. A check or cash records {fee}; a waiver records $0. Either one lets you start the petition.</p>
        </div>
      </div>
      <div className="card-body">
        <div className="pay-methods" role="radiogroup" aria-label="How they paid">
          {METHODS.map((m) => (
            <label key={m.id} className={`pay-method${method === m.id ? " on" : ""}`}>
              <input type="radio" name="pay-method" value={m.id} checked={method === m.id} onChange={() => setMethod(m.id)} /> {m.label}
            </label>
          ))}
        </div>
        <label className="pay-note">
          Note
          <input className="input" aria-label="Note" placeholder={method === "waived" ? "Why the fee is waived" : "e.g. Check 1042"} value={note} maxLength={200} onChange={(e) => setNote(e.target.value)} />
        </label>
        <div className="actions" style={{ marginTop: 12 }}>
          <button className="btn primary small" type="button" disabled={busy || paused} title={paused ? PAUSED_REASON : undefined} onClick={save}>
            {busy ? <LoaderCircle size={15} className="spin" /> : <CircleDollarSign size={15} />} Record payment
          </button>
          <button className="btn small" type="button" disabled={busy} onClick={onClose}>
            Cancel
          </button>
        </div>
        {error && <p className="err">{error}</p>}
      </div>
    </section>
  );
}

function FindingBlock({ c, f }: { c: CaseView; f: Finding }) {
  const { asOf, paused } = useApp();
  const pill = statusPill(f.status, f.eligibleOn, asOf, f.unconfirmed.length);
  return (
    <div className="finding">
      <div className="finding-top">
        <h4>{REMEDY[f.remedy]}</h4>
        <Pill tone={pill.tone}>{pill.text}</Pill>
        <span className="chip cite">{f.rule.cite}</span>
      </div>
      <p className="rule-title">{f.rule.title}</p>
      <p className="when">{whenText(f, asOf)}</p>
      {f.why.length > 0 && (
        <ol className="why">
          {f.why.map((w, i) => (
            <li key={i}>{prettyDates(w)}</li>
          ))}
        </ol>
      )}
      {f.unconfirmed.length > 0 && (
        <div className="box amber">
          <div className="box-title">
            <ScanText size={15} /> Read from a page image (a scan, handwriting or a signature): check these against the page
          </div>
          {paused && <PausedReason />}
          {f.unconfirmed.map((fact) => (
            <FactRow key={fact.key} caseId={c.caseId} fact={fact} />
          ))}
        </div>
      )}
      {f.review.length > 0 && (
        <div className="box violet">
          <div className="box-title">
            <Scale size={15} /> Your call
          </div>
          {paused && <PausedReason />}
          <ul>
            {f.review.map((r, i) => (
              <li key={i}>{prettyDates(r)}</li>
            ))}
          </ul>
        </div>
      )}
      {f.missing.length > 0 && (
        <div className="box pink">
          <div className="box-title">
            <TriangleAlert size={15} /> Missing
          </div>
          <ul>
            {f.missing.map((m) => (
              <li key={m}>No document gave the {m}</li>
            ))}
          </ul>
        </div>
      )}
      {f.confirm.length > 0 && (
        <div className="box plain">
          <div className="box-title">
            <ListChecks size={15} /> Check before filing
          </div>
          <ul>
            {f.confirm.map((r, i) => (
              <li key={i}>{prettyDates(r)}</li>
            ))}
          </ul>
        </div>
      )}
      {f.facts.length > 0 && (
        <details className="details">
          <summary>
            <ChevronRight size={14} /> Based on {plural(f.facts.length, "fact")} quoted from the documents
          </summary>
          <div style={{ marginTop: 6 }}>
            {f.facts.map((fact) => (
              <FactRow key={fact.key} caseId={c.caseId} fact={fact} />
            ))}
          </div>
        </details>
      )}
    </div>
  );
}

type AnyFact = Pick<FactRef, "key" | "field" | "value" | "file" | "page" | "quote" | "verification">;

export function FactRow({ caseId, fact }: { caseId: string; fact: AnyFact }) {
  const { confirmations, answer, paused } = useApp();
  const given = confirmations[caseId]?.[fact.key];
  let actions;
  if (given?.reject) {
    actions = (
      <>
        <Pill tone="grey">Rejected</Pill>
        <button className="btn ghost small" type="button" disabled={paused} onClick={() => answer(caseId, fact.key, null)} title={paused ? PAUSED_REASON : "Undo"}>
          <Undo2 size={14} />
        </button>
      </>
    );
  } else if (given) {
    actions = (
      <>
        <Pill tone="green">
          <Check size={13} /> Confirmed
        </Pill>
        <button className="btn ghost small" type="button" disabled={paused} onClick={() => answer(caseId, fact.key, null)} title={paused ? PAUSED_REASON : "Undo"}>
          <Undo2 size={14} />
        </button>
      </>
    );
  } else if (fact.verification === "verified") {
    actions = (
      <Pill tone="green">
        <Check size={13} /> Quote found
      </Pill>
    );
  } else if (fact.verification === "illegible") {
    actions = <Pill tone="amber">Couldn't read</Pill>;
  } else {
    actions = (
      <>
        {fact.verification !== "needs_confirmation" && <Pill tone="pink">{fact.verification === "value_mismatch" ? "Value differs" : "Quote not found"}</Pill>}
        <button className="btn small" type="button" disabled={paused} title={paused ? PAUSED_REASON : undefined} onClick={() => answer(caseId, fact.key, {})}>
          <Check size={14} /> Confirm
        </button>
        <button
          className="btn ghost small"
          type="button"
          disabled={paused}
          onClick={() => answer(caseId, fact.key, { reject: true })}
          title={paused ? PAUSED_REASON : "Reject: the page says something else"}
        >
          <X size={14} />
        </button>
      </>
    );
  }
  return (
    <div className="fact" key={`${fact.key}-${given ? (given.reject ? "r" : "c") : "o"}`}>
      <span className="fact-field">{FIELD[fact.field] ?? fact.field}</span>
      <div style={{ minWidth: 0 }}>
        <div className="fact-value">{fieldValue(fact.field, fact.value)}</div>
        <div className="quote">
          <q>{maskQuote(fact.field, fact.value, fact.quote)}</q>{" "}
          <a className="src" href={fileUrl(caseId, fact.file, fact.page)} target="_blank" rel="noreferrer">
            {fact.file} p.{fact.page} <ExternalLink size={11} />
          </a>
        </div>
      </div>
      <div className="fact-actions">{actions}</div>
    </div>
  );
}

/** Saves the value the lawyer typed from an illegible page as a confirmation. */
export function saveTypedFact(answer: AppState["answer"], caseId: string, key: string, typed: string): boolean {
  const value = typed.trim();
  if (!value) return false;
  answer(caseId, key, { value });
  return true;
}

function documentTitle(c: CaseView, file: string, page: number): string {
  const seg = c.segments.find((s) => s.file === file && s.pages.includes(page));
  return seg?.title?.trim() || (seg ? DOC[seg.docType] ?? seg.docType : file);
}

function IllegibleRow({ caseId, fact, title }: { caseId: string; fact: KeyedFact; title: string }) {
  const { confirmations, answer, paused } = useApp();
  const [typed, setTyped] = useState("");
  const given = confirmations[caseId]?.[fact.key];
  const label = FIELD[fact.field] ?? fact.field;
  return (
    <form
      className="fact"
      onSubmit={(e) => {
        e.preventDefault();
        if (saveTypedFact(answer, caseId, fact.key, typed)) setTyped("");
      }}
    >
      <span className="fact-field">{label}</span>
      <div style={{ minWidth: 0 }}>
        <div className="fact-value muted">{given?.value ? `Typed from the page: ${given.value}` : "Couldn't read this value"}</div>
        <div className="quote">
          <b>{title}</b> <span>{fact.file} p.{fact.page}</span>{" "}
          <a className="src" href={fileUrl(caseId, fact.file, fact.page)} target="_blank" rel="noreferrer">
            {fact.file} p.{fact.page} <ExternalLink size={11} />
          </a>
        </div>
      </div>
      <div className="fact-actions">
        {given ? (
          <>
            <Pill tone={given.reject ? "grey" : "green"}>{given.reject ? "Rejected" : "Confirmed"}</Pill>
            <button className="btn ghost small" type="button" disabled={paused} onClick={() => answer(caseId, fact.key, null)} title={paused ? PAUSED_REASON : "Undo"}>
              <Undo2 size={14} />
            </button>
          </>
        ) : (
          <>
            <input
              className="input"
              aria-label={`Value for ${label}`}
              placeholder="Type the value from the page"
              value={typed}
              disabled={paused}
              onChange={(e) => setTyped(e.target.value)}
            />
            <button className="btn small" type="submit" disabled={paused || !typed.trim()}>
              Save
            </button>
          </>
        )}
      </div>
    </form>
  );
}

function CouldntRead({ c }: { c: CaseView }) {
  const facts = c.facts.filter((f) => f.verification === "illegible");
  if (!facts.length) return null;
  return (
    <section className="card" style={{ animationDelay: "40ms" }}>
      <div className="card-head">
        <div>
          <h2>Couldn't read</h2>
          <p>These values could not be read from the page. Type them in from the original.</p>
        </div>
      </div>
      <div>
        {facts.map((f) => (
          <IllegibleRow key={f.key} caseId={c.caseId} fact={f} title={documentTitle(c, f.file, f.page)} />
        ))}
      </div>
    </section>
  );
}

/**
 * The documents behind the picked charge, one row each; a row opens its facts. A case with no charge
 * found lists every document, since there is nothing to pick.
 */
function Documents({ c, charge, hasCharges, initialDoc }: { c: CaseView; charge: ChargeSummary | null; hasCharges: boolean; initialDoc: string | null }) {
  const [open, setOpen] = useState<string | null>(initialDoc);
  const pages = c.files.reduce((n, f) => n + f.pages, 0);
  const linked = new Set(chargesOf(c).flatMap((ch) => ch.files));
  const own = charge ? c.files.filter((f) => charge.files.includes(f.file)) : hasCharges ? [] : c.files;
  const other = charge ? c.files.filter((f) => !linked.has(f.file)) : [];
  const row = (file: CaseView["files"][number]) => <DocRow key={file.file} c={c} file={file} open={open === file.file} onOpen={() => setOpen(open === file.file ? null : file.file)} />;
  return (
    <section className="card" style={{ animationDelay: "80ms" }} data-tour="case-facts">
      <div className="card-head">
        <div>
          <h2>{charge ? `Documents for ${offenseLabel(charge)}` : "Documents"}</h2>
          <p>
            {plural(c.files.length, "file")} · {plural(pages, "page")} · read in {(c.totals.ms / 1000).toFixed(1)} s on {fmtDay(dayOf(c.readAt))}
          </p>
        </div>
      </div>
      <div>
        {own.map(row)}
        {charge && own.length === 0 && <p className="empty">No document was tied to this charge.</p>}
        {!charge && hasCharges && <p className="empty">Pick a charge to see the documents it came from.</p>}
        {other.length > 0 && (
          <>
            <div className="doc-group">Other papers in the file</div>
            {other.map(row)}
          </>
        )}
      </div>
    </section>
  );
}

function DocRow({ c, file, open, onOpen }: { c: CaseView; file: CaseView["files"][number]; open: boolean; onOpen: () => void }) {
  const segments = c.segments.filter((s) => s.file === file.file);
  const facts = c.facts.filter((f) => f.file === file.file);
  const verified = facts.filter((f) => f.verification === "verified").length;
  return (
    <div className={`doc${open ? " open" : ""}`} data-doc={file.file}>
      <div className="doc-top">
        <button type="button" className="doc-toggle" aria-expanded={open} onClick={onOpen}>
          <ChevronRight size={14} className="doc-chev" />
          <FileText size={17} color="#646983" />
          <b>{file.file}</b>
          <span className="muted">
            {plural(facts.length, "fact")}
            {facts.length - verified ? `, ${facts.length - verified} to check` : ""}
          </span>
        </button>
        <a className="src" style={{ marginLeft: "auto" }} href={fileUrl(c.caseId, file.file)} target="_blank" rel="noreferrer">
          Open <ExternalLink size={11} />
        </a>
      </div>
      {segments.map((s, i) => (
        <div key={i} className="doc-meta">
          <span style={{ color: "var(--ink-2)", fontWeight: 600 }}>{s.title?.trim() ? `${s.title.trim()} · read as ${DOC[s.docType] ?? s.docType}` : DOC[s.docType] ?? s.docType}</span>
          <span>
            {s.pages.length > 1 ? `pages ${s.pages.join("–")}` : `page ${s.pages[0]}`} · {Math.round(s.confidence * 100)}% sure
            {s.rotation ? ` · turned ${s.rotation}°` : ""}
          </span>
          {file.scannedPages.length > 0 && <Pill tone="amber">Scan</Pill>}
          {s.unread && (
            <p className="doc-unread">
              <b>Not read:</b> {s.unread} Open it to check; anything the petition needs from it is left for you to fill.
            </p>
          )}
        </div>
      ))}
      {open && (
        <div className="doc-facts">
          {facts.map((f: KeyedFact) => (
            <FactRow key={f.key} caseId={c.caseId} fact={f} />
          ))}
          {facts.length === 0 && <p className="muted">No facts were read from this document.</p>}
        </div>
      )}
    </div>
  );
}

function HowRead({ c }: { c: CaseView }) {
  const v = c.totals.verification;
  return (
    <section className="card" style={{ animationDelay: "140ms" }}>
      <div className="card-head">
        <div>
          <h2>How the facts were checked</h2>
          <p>Every fact carries the words it came from and its page</p>
        </div>
      </div>
      <div className="card-body" style={{ display: "flex", flexDirection: "column", gap: 12, fontSize: 13.5 }}>
        <div className="vcounts">
          <Pill tone="green">{v.verified} quotes found on the page</Pill>
          {v.needs_confirmation > 0 && <Pill tone="amber">{v.needs_confirmation} read from page images</Pill>}
          {v.illegible > 0 && <Pill tone="amber">{v.illegible} couldn't be read</Pill>}
          {v.quote_not_found + v.value_mismatch > 0 && <Pill tone="pink">{v.quote_not_found + v.value_mismatch} didn't check out</Pill>}
        </div>
        <div className="muted">
          A fact read from a scan or a handwritten entry counts only after you confirm it against the page.
          {c.judgment.ignored ? ` ${plural(c.judgment.ignored, "fact")} left out because the words weren't on the page.` : ""}
        </div>
      </div>
    </section>
  );
}
