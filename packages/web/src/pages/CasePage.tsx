import { useState } from "react";
import { Check, ChevronRight, CircleCheck, ClipboardList, Clock, ExternalLink, FileText, Info, ListChecks, Scale, ScanText, TriangleAlert, Undo2, X } from "lucide-react";
import type { FactRef, Finding } from "@expunction/judge";
import { fileUrl, type CaseView, type KeyedFact } from "../api.ts";
import { dayOf, bestOf, chargesOf, DOC, FIELD, fieldValue, fmtDay, maskQuote, modelName, nameOf, offenseLabel, plural, prettyDates, relative, REMEDY, sentence, statusPill, TRACK, whenText, type Tone } from "../lib.ts";
import { Content, ModelChip, PAUSED_REASON, PausedReason, Pill, Top, useApp, type AppState } from "../ui.tsx";

const HERO: Record<Tone, { bg: string; fg: string }> = {
  green: { bg: "#E3F8EF", fg: "#047857" },
  violet: { bg: "#E3F6F2", fg: "#0B9F8A" },
  blue: { bg: "#E2F3FE", fg: "#0369A1" },
  amber: { bg: "#FFF3DC", fg: "#B45309" },
  pink: { bg: "#FDE9E5", fg: "#D4351C" },
  grey: { bg: "#F0F1F6", fg: "#4A5068" },
};

export function CasePage({ caseId }: { caseId: string }) {
  const { data, asOf } = useApp();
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
        {c.lead.petitions[0] ? (
          <a className="btn primary" href={`#/petitions/${c.lead.petitions[0].id}`}>
            <FileText size={16} /> Open petition
          </a>
        ) : best?.finding.status === "eligible" ? (
          <a className="btn primary" href="#/petitions">
            <FileText size={16} /> Draft petition
          </a>
        ) : null}
      </Top>
      <Content>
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
            {j.arrests.map((a) => (
              <div key={a.id} style={{ display: "flex", flexDirection: "column", gap: 16 }}>
                <div className="arrest-head">
                  Arrest {a.arrestDate ? fmtDay(a.arrestDate) : "(date not found)"}
                  {a.agency ? ` · ${sentence(a.agency)}` : ""}
                </div>
                {a.charges.map((ch) => (
                  <section key={ch.id} className="card">
                    <div className="charge-head">
                      <div style={{ minWidth: 0 }}>
                        <h3>{offenseLabel(ch)}</h3>
                        <p>{[ch.causeNumber && `Cause ${ch.causeNumber}`, ch.court && sentence(ch.court), ch.county && `${sentence(ch.county).replace(/\s+county$/i, "")} County`, ch.statute].filter(Boolean).join(" · ")}</p>
                      </div>
                      <span style={{ marginLeft: "auto" }}>
                        <Pill tone="grey">
                          {TRACK[ch.ended]}
                          {ch.endedOn ? ` ${fmtDay(ch.endedOn)}` : ""}
                        </Pill>
                      </span>
                    </div>
                    {ch.findings.length === 0 && <div className="finding muted">No remedy applies to this outcome.</div>}
                    {ch.findings.map((f) => (
                      <FindingBlock key={f.remedy} c={c} f={f} />
                    ))}
                  </section>
                ))}
              </div>
            ))}
            <p className="notice">
              <Info size={16} style={{ flex: "0 0 16px", marginTop: 1 }} />
              <span>
                {data.notice} Your confirmations are saved with the firm's records and apply every time the case is checked.
              </span>
            </p>
          </div>

          <div style={{ display: "flex", flexDirection: "column", gap: 16 }}>
            <CouldntRead c={c} />
            <Documents c={c} />
            <HowRead c={c} />
          </div>
        </div>
      </Content>
    </>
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

function Documents({ c }: { c: CaseView }) {
  const pages = c.files.reduce((n, f) => n + f.pages, 0);
  return (
    <section className="card" style={{ animationDelay: "80ms" }} data-tour="case-facts">
      <div className="card-head">
        <div>
          <h2>Documents</h2>
          <p>
            {plural(c.files.length, "file")} · {plural(pages, "page")} · read in {(c.totals.ms / 1000).toFixed(1)} s on {fmtDay(dayOf(c.readAt))}
          </p>
        </div>
      </div>
      <div>
        {c.files.map((file) => {
          const segments = c.segments.filter((s) => s.file === file.file);
          const facts = c.facts.filter((f) => f.file === file.file);
          const verified = facts.filter((f) => f.verification === "verified").length;
          return (
            <div key={file.file} className="doc">
              <div className="doc-top">
                <FileText size={17} color="#646983" />
                <b>{file.file}</b>
                <a className="src" style={{ marginLeft: "auto" }} href={fileUrl(c.caseId, file.file)} target="_blank" rel="noreferrer">
                  Open <ExternalLink size={11} />
                </a>
              </div>
              {segments.map((s, i) => (
                <div key={i} className="doc-meta">
                  <span style={{ color: "var(--ink-2)", fontWeight: 600 }}>
                    {s.title?.trim() ? `${s.title.trim()} · read as ${DOC[s.docType] ?? s.docType}` : DOC[s.docType] ?? s.docType}
                  </span>
                  <span>
                    {s.pages.length > 1 ? `pages ${s.pages.join("–")}` : `page ${s.pages[0]}`} · {Math.round(s.confidence * 100)}% sure
                    {s.rotation ? ` · turned ${s.rotation}°` : ""}
                  </span>
                  <ModelChip model={s.model} />
                  {file.scannedPages.length > 0 && <Pill tone="amber">Scan</Pill>}
                  {s.unread && (
                    <p className="doc-unread">
                      <b>Not read:</b> {s.unread} Open it to check; anything the petition needs from it is left for you to fill.
                    </p>
                  )}
                </div>
              ))}
              <details className="details">
                <summary>
                  <ChevronRight size={14} /> {plural(facts.length, "fact")}: {verified} with the quote found{facts.length - verified ? `, ${facts.length - verified} to check` : ""}
                </summary>
                <div style={{ marginTop: 6 }}>
                  {facts.map((f: KeyedFact) => (
                    <FactRow key={f.key} caseId={c.caseId} fact={f} />
                  ))}
                </div>
              </details>
            </div>
          );
        })}
      </div>
    </section>
  );
}

function HowRead({ c }: { c: CaseView }) {
  const { data } = useApp();
  const v = c.totals.verification;
  return (
    <section className="card" style={{ animationDelay: "140ms" }}>
      <div className="card-head">
        <div>
          <h2>How this was read</h2>
          <p>AI reads the pages; code checks every quote; the rules decide</p>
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
          {plural(c.totals.calls, "AI call")} · {c.totals.tokensIn.toLocaleString()} tokens in · {c.totals.tokensOut.toLocaleString()} out · Fireworks Nexus Auto
        </div>
        <div className="vcounts">
          {Object.entries(c.totals.models).map(([m, n]) => (
            <span key={m} className="chip" title={m}>
              {modelName(m)} × {n}
            </span>
          ))}
        </div>
        <div className="muted">
          Rules: {data.judgedInMs} ms for all cases, no AI.{c.judgment.ignored ? ` ${plural(c.judgment.ignored, "fact")} left out because the quote didn't check out.` : ""}
        </div>
      </div>
    </section>
  );
}
