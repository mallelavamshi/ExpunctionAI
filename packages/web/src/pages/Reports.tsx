import { ClipboardCheck, Printer } from "lucide-react";
import type { CaseView } from "../api.ts";
import { bestOf, caseLine, chargesOf, DOC, fieldValue, FIELD, fmtDay, initials, LEVEL, nameOf, openItems, plural, prettyDates, REMEDY, statusPill, TRACK, whenText } from "../lib.ts";
import { Content, Pill, Top, useApp } from "../ui.tsx";

export function Reports({ caseId }: { caseId?: string }) {
  const { data } = useApp();
  const c = caseId ? data.cases.find((x) => x.caseId === caseId) : undefined;
  return c ? <Report c={c} /> : <List />;
}

function List() {
  const { data, asOf } = useApp();
  return (
    <>
      <Top title="Screening reports" sub="A one-page summary of each client's file: what the documents say, what the rules found, and what's left to check" />
      <Content>
        <section className="card">
          <div className="table-wrap">
            <table className="t">
              <thead>
                <tr>
                  <th style={{ width: "26%" }}>Client</th>
                  <th style={{ width: "34%" }}>Case</th>
                  <th style={{ width: "20%" }}>Result</th>
                  <th style={{ width: "20%" }}>Open items</th>
                </tr>
              </thead>
              <tbody>
                {data.cases.map((c) => {
                  const best = bestOf(c);
                  const pill = best ? statusPill(best.finding.status, best.finding.eligibleOn, asOf, best.finding.unconfirmed.length) : { tone: "pink" as const, text: "No charge found" };
                  const line = caseLine(c);
                  const go = () => (location.hash = `#/reports/${c.caseId}`);
                  return (
                    <tr key={c.caseId} onClick={go} onKeyDown={(e) => e.key === "Enter" && go()} tabIndex={0}>
                      <td>
                        <span className="who">
                          <span className="avatar">{initials(nameOf(c))}</span>
                          {nameOf(c)}
                        </span>
                      </td>
                      <td>
                        {line.title}
                        <span className="cell-sub">{line.sub}</span>
                      </td>
                      <td>
                        <Pill tone={pill.tone}>{pill.text}</Pill>
                        {best && <span className="cell-sub">{REMEDY[best.finding.remedy]}</span>}
                      </td>
                      <td>{openItems(c).length ? plural(openItems(c).length, "item") : <span className="muted">None</span>}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
          <div className="table-foot">
            <span>{plural(data.cases.length, "report")}</span>
            <span>Click a client to open the report; print it from there</span>
          </div>
        </section>
      </Content>
    </>
  );
}

function Report({ c }: { c: CaseView }) {
  const { data, asOf } = useApp();
  const j = c.judgment;
  const best = bestOf(c);
  const pages = c.files.reduce((n, f) => n + f.pages, 0);
  const scanned = c.files.reduce((n, f) => n + f.scannedPages.length, 0);
  const models = Object.entries(c.totals.models);
  const v = c.totals.verification;

  return (
    <>
      <Top title="Screening report" sub={nameOf(c)} back={{ href: "#/reports", label: "Screening reports" }}>
        <a className="btn" href={`#/cases/${c.caseId}`}>
          Open case
        </a>
        <button className="btn primary" type="button" onClick={() => window.print()}>
          <Printer size={16} /> Print
        </button>
      </Top>
      <Content>
        <article className="card report">
          <div style={{ display: "flex", alignItems: "flex-start", gap: 14 }}>
            <span className="hero-icon" style={{ background: "#E3F6F2" }}>
              <ClipboardCheck size={22} color="#0B9F8A" />
            </span>
            <div style={{ flex: 1 }}>
              <div className="muted" style={{ fontSize: 12, fontWeight: 600, letterSpacing: "0.06em", textTransform: "uppercase" }}>
                {data.firm.firm.name} · Screening report · confidential
              </div>
              <h2 style={{ margin: "4px 0 2px", fontSize: 22 }}>{nameOf(c)}</h2>
              <div className="muted">
                Born {fmtDay(j.person.dateOfBirth)} · {plural(j.arrests.length, "arrest")}, {plural(chargesOf(c).length, "charge")} · judged as of {fmtDay(asOf)}
              </div>
            </div>
            {best && (
              <div style={{ textAlign: "right" }}>
                <Pill tone={statusPill(best.finding.status, best.finding.eligibleOn, asOf, best.finding.unconfirmed.length).tone}>
                  {statusPill(best.finding.status, best.finding.eligibleOn, asOf, best.finding.unconfirmed.length).text}
                </Pill>
                <div style={{ marginTop: 4, fontWeight: 650 }}>{REMEDY[best.finding.remedy]}</div>
              </div>
            )}
          </div>

          {j.arrests.map((a) => (
            <section key={a.id}>
              <h2>
                Arrest {a.id.replace(/^A/, "")}: {fmtDay(a.arrestDate)}
                {a.agency && <span className="muted" style={{ fontWeight: 500 }}> · {a.agency}</span>}
              </h2>
              {a.charges.map((ch) => (
                <div key={ch.id} style={{ marginBottom: 14 }}>
                  <h3>
                    {ch.offense ?? "Offense not found"}
                    <span className="muted" style={{ fontWeight: 500 }}>
                      {ch.level && ` · ${LEVEL[ch.level] ?? ch.level}`}
                      {ch.causeNumber && ` · cause ${ch.causeNumber}`}
                      {ch.court && ` · ${ch.court}`}
                      {` · ${TRACK[ch.ended]}`}
                      {ch.endedOn && ` ${fmtDay(ch.endedOn)}`}
                    </span>
                  </h3>
                  <table>
                    <thead>
                      <tr>
                        <th style={{ width: "16%" }}>Remedy</th>
                        <th style={{ width: "22%" }}>Result</th>
                        <th>Why, and what to check</th>
                      </tr>
                    </thead>
                    <tbody>
                      {ch.findings.map((f) => (
                        <tr key={f.remedy}>
                          <td>
                            <b>{REMEDY[f.remedy]}</b>
                            <div className="muted" style={{ fontSize: 12 }}>
                              {f.rule.cite}
                            </div>
                          </td>
                          <td>{whenText(f, asOf)}</td>
                          <td>
                            <ul style={{ margin: 0, paddingLeft: 18, lineHeight: 1.5 }}>
                              {f.why.map((w, i) => (
                                <li key={i}>{prettyDates(w)}</li>
                              ))}
                            </ul>
                            {[...f.missing.map((m) => `Missing: ${m}`), ...f.unconfirmed.map((u) => `Confirm from scan: ${FIELD[u.field] ?? u.field} = ${fieldValue(u.field, u.value)} (${u.file} p${u.page})`), ...f.review.map((r) => `Your call: ${r}`), ...f.confirm.map((r) => `Check: ${r}`)].length > 0 && (
                              <ul style={{ margin: "6px 0 0", paddingLeft: 18, lineHeight: 1.5, color: "#B45309" }}>
                                {f.missing.map((m, i) => (
                                  <li key={`m${i}`}>Missing: {m}</li>
                                ))}
                                {f.unconfirmed.map((u) => (
                                  <li key={u.key}>
                                    Confirm from scan: {FIELD[u.field] ?? u.field} = {fieldValue(u.field, u.value)} ({u.file} p{u.page})
                                  </li>
                                ))}
                                {f.review.map((r, i) => (
                                  <li key={`r${i}`}>Your call: {prettyDates(r)}</li>
                                ))}
                                {f.confirm.map((r, i) => (
                                  <li key={`c${i}`}>Check: {prettyDates(r)}</li>
                                ))}
                              </ul>
                            )}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              ))}
            </section>
          ))}

          <h2>Documents read</h2>
          <table>
            <thead>
              <tr>
                <th>File</th>
                <th>Pages</th>
                <th>Read as</th>
              </tr>
            </thead>
            <tbody>
              {c.files.map((f) => (
                <tr key={f.file}>
                  <td className="mono">{f.file}</td>
                  <td>
                    {f.pages}
                    {f.scannedPages.length > 0 && <span className="muted"> ({f.scannedPages.length} scanned)</span>}
                  </td>
                  <td>
                    {c.segments
                      .filter((s) => s.file === f.file)
                      .map((s) => `${DOC[s.docType] ?? s.docType} (p${s.pages.join(",")})`)
                      .join("; ")}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
          <p className="muted" style={{ fontSize: 12.5, lineHeight: 1.55, marginTop: 14 }}>
            {plural(pages, "page")} ({scanned} scanned) read by Fireworks Nexus Auto in {(c.totals.ms / 1000).toFixed(1)} s with {plural(c.totals.calls, "call")} (
            {models.map(([m, n]) => `${m} ×${n}`).join(", ")}). {v.verified} facts checked against the page text, {v.needs_confirmation} read from scans for you to confirm,{" "}
            {v.illegible} illegible for you to type in from the page, {v.quote_not_found + v.value_mismatch} left out because their quote didn't check out. Eligibility was decided by code, not AI. {data.notice}
          </p>
          <p className="muted" style={{ fontSize: 11.5 }}>Fictional sample data.</p>
        </article>
      </Content>
    </>
  );
}
