import { useState } from "react";
import { CircleCheck, Play, RefreshCw, Upload } from "lucide-react";
import { dayOf, bestOf, caseLine, countyOf, fmtDay, fmtShort, initials, inLibraryTab, nameOf, openItems, plural, REMEDY, statusPill, type Bucket } from "../lib.ts";
import { LIBRARY_TABS, libraryTab } from "../nav.ts";
import { Content, Pill, Top, useApp } from "../ui.tsx";

export function Library() {
  const { data, asOf, recheck, checking, checkedAt, query } = useApp();
  const tab = libraryTab(location.hash);
  const [ranAt, setRanAt] = useState<number | null>(null);
  const cases = data.cases;
  const count = (id: Bucket | "all") => cases.filter((c) => inLibraryTab(c, id)).length;
  const q = query.trim().toLowerCase();
  const shown = cases.filter((c) => inLibraryTab(c, tab) && (!q || `${nameOf(c)} ${caseLine(c).title} ${countyOf(c)}`.toLowerCase().includes(q)));
  const pages = cases.reduce((n, c) => n + c.files.reduce((m, f) => m + f.pages, 0), 0);
  const tabLabel = LIBRARY_TABS.find((t) => t.id === tab)?.label ?? "All cases";

  return (
    <>
      <Top title="Case library" sub={`${plural(cases.length, "closed case")} · ${plural(pages, "page")} read from uploaded PDFs · judged as of ${fmtDay(asOf)}`}>
        <a className="btn" href="#/import">
          <Upload size={16} /> Import
        </a>
        <button
          className="btn primary"
          type="button"
          disabled={checking}
          onClick={() => {
            setRanAt(Date.now());
            recheck();
          }}
        >
          {checking ? <RefreshCw size={16} className="spin" /> : <Play size={16} />} Run check
        </button>
      </Top>
      <Content>
        {ranAt !== null && checkedAt >= ranAt && (
          <div className="banner">
            <CircleCheck size={22} color="#047857" />
            <div>
              <b>
                Check finished: {plural(cases.length, "case")} in {data.judgedInMs} ms
              </b>
              <p>Judged against Chapter 55A and the nondisclosure rules in code. No AI calls; every finding is backed by a court document.</p>
            </div>
            <div className="summary">
              <Pill tone="green">{count("now")} eligible now</Pill>
              <Pill tone="blue">{count("later")} eligible later</Pill>
              <Pill tone="amber">{count("needs")} need you</Pill>
              <Pill tone="pink">{count("missing")} missing facts</Pill>
              <Pill tone="grey">{count("no")} not eligible</Pill>
            </div>
          </div>
        )}
        <section className="card" data-tour="library">
          <div className="card-head">
            <div>
              <h2>{tabLabel}</h2>
            </div>
          </div>
          <div className="table-wrap">
            <table className="t">
              <thead>
                <tr>
                  <th style={{ width: "24%" }}>Client</th>
                  <th style={{ width: "30%" }}>Case</th>
                  <th style={{ width: "11%" }}>County</th>
                  <th style={{ width: "10%" }}>Source</th>
                  <th style={{ width: "10%" }}>Read</th>
                  <th style={{ width: "15%" }}>Status</th>
                </tr>
              </thead>
              <tbody>
                {shown.map((c) => {
                  const line = caseLine(c);
                  const best = bestOf(c);
                  const pill = best ? statusPill(best.finding.status, best.finding.eligibleOn, asOf, best.finding.unconfirmed.length) : { tone: "pink" as const, text: "No charge found" };
                  const open = openItems(c);
                  const go = () => (location.hash = `#/cases/${c.caseId}`);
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
                      <td>{countyOf(c)}</td>
                      <td>{c.source === "inbox" ? "Import" : "Upload"}</td>
                      <td className="num">{fmtShort(dayOf(c.readAt), asOf)}</td>
                      <td>
                        <Pill tone={pill.tone}>{pill.text}</Pill>
                        {best && (
                          <span className="cell-sub">
                            {REMEDY[best.finding.remedy]}
                            {open.length > 0 && <span style={{ color: "#B45309", fontWeight: 600 }}> · {plural(open.length, "open item")}</span>}
                          </span>
                        )}
                      </td>
                    </tr>
                  );
                })}
                {shown.length === 0 && (
                  <tr>
                    <td colSpan={6} className="empty">
                      {cases.length === 0 ? "No case output yet. Run pnpm read to read the sample cases." : "No cases match."}
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
          <div className="table-foot">
            <span>
              Showing {shown.length} of {cases.length}
            </span>
            <span>Click a client to see each finding and the quotes behind it</span>
          </div>
        </section>
      </Content>
    </>
  );
}
