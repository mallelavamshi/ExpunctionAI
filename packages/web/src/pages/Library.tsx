import { useState } from "react";
import { CircleCheck, Play, RefreshCw, Upload } from "lucide-react";
import type { CaseView } from "../api.ts";
import { bestOf, bucketOf, caseLine, countyOf, fmtDay, fmtShort, initials, nameOf, openItems, plural, REMEDY, statusPill, type Bucket } from "../lib.ts";
import { Pill, Top, useApp } from "../ui.tsx";

const TABS: { id: Bucket | "all"; label: string }[] = [
  { id: "all", label: "All" },
  { id: "now", label: "Eligible now" },
  { id: "later", label: "Eligible later" },
  { id: "needs", label: "Needs you" },
  { id: "missing", label: "Missing facts" },
  { id: "no", label: "Not eligible" },
];

export function Library() {
  const { data, asOf, recheck, checking, checkedAt, query } = useApp();
  const [tab, setTab] = useState<Bucket | "all">("all");
  const [ranAt, setRanAt] = useState<number | null>(null);
  const cases = data.cases;
  /** Tabs by best result, except "needs" and "missing", which hold any client with such an open item. */
  const inTab = (c: CaseView, id: Bucket | "all") => {
    if (id === "all") return true;
    const open = openItems(c);
    if (id === "needs") return open.some((o) => o.finding.status !== "missing_facts");
    if (id === "missing") return !c.judgment.best || open.some((o) => o.finding.status === "missing_facts");
    return bucketOf(c.judgment.best?.status) === id;
  };
  const count = (id: Bucket | "all") => cases.filter((c) => inTab(c, id)).length;
  const q = query.trim().toLowerCase();
  const shown = cases.filter((c) => inTab(c, tab) && (!q || `${nameOf(c)} ${caseLine(c).title} ${countyOf(c)}`.toLowerCase().includes(q)));
  const pages = cases.reduce((n, c) => n + c.files.reduce((m, f) => m + f.pages, 0), 0);

  return (
    <>
      <Top title="Case library" sub={`${plural(cases.length, "closed case")} · ${plural(pages, "page")} read from uploaded PDFs · judged as of ${fmtDay(asOf)}`}>
        <button className="btn" type="button" disabled title="Not built yet">
          <Upload size={16} /> Import
        </button>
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
      <div className="content">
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
              <Pill tone="violet">{count("later")} eligible later</Pill>
              <Pill tone="amber">{count("needs")} need you</Pill>
              <Pill tone="pink">{count("missing")} missing facts</Pill>
              <Pill tone="grey">{count("no")} not eligible</Pill>
            </div>
          </div>
        )}
        <section className="card">
          <div className="tabs" role="tablist">
            {TABS.map((t) => (
              <button key={t.id} type="button" role="tab" className="tab" aria-selected={tab === t.id} onClick={() => setTab(t.id)}>
                {t.label} <span className="count num">{count(t.id)}</span>
              </button>
            ))}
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
                      <td>Upload</td>
                      <td className="num">{fmtShort(c.readAt.slice(0, 10), asOf)}</td>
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
      </div>
    </>
  );
}
