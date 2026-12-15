import { CircleDollarSign, Handshake, Mail, MousePointerClick } from "lucide-react";
import type { CaseView, Stage } from "../api.ts";
import { bestOf, fmtShort, nameOf, plural, REMEDY } from "../lib.ts";
import { Top, useApp } from "../ui.tsx";

const LANES: { id: string; label: string; stages: Stage[]; next: string }[] = [
  { id: "contacted", label: "Emailed", stages: ["contacted"], next: "Waiting for them to open the link" },
  { id: "opened", label: "Opened link", stages: ["opened"], next: "Waiting for them to confirm who they are" },
  { id: "verified", label: "Saw result", stages: ["verified"], next: "Waiting for a yes" },
  { id: "said_yes", label: "Said yes", stages: ["said_yes"], next: "Waiting for payment" },
  { id: "paid", label: "Paid", stages: ["paid"], next: "Draft the petition" },
  { id: "court", label: "In court", stages: ["petition", "filed", "hearing_set", "granted", "denied"], next: "" },
];

const COURT_TEXT: Partial<Record<Stage, string>> = {
  petition: "Petition drafted",
  filed: "Filed, waiting",
  hearing_set: "Hearing set",
  granted: "Granted",
  denied: "Denied",
};

/** When the lead last moved, from the portal and outreach timestamps. */
function lastMove(c: CaseView): string | undefined {
  const p = c.lead.portal;
  return p?.paidAt ?? p?.saidYesAt ?? p?.verifiedAt ?? p?.openedAt ?? c.lead.outreach?.sentAt;
}

export function Leads() {
  const { data, asOf } = useApp();
  const at = (stages: Stage[]) => data.cases.filter((c) => stages.includes(c.lead.stage));
  const contacted = data.cases.filter((c) => c.lead.outreach?.sentAt).length;
  const yes = data.cases.filter((c) => c.lead.portal?.saidYesAt).length;
  const paid = data.cases.filter((c) => c.lead.payment).length;
  const kpis = [
    { label: "Emailed", value: contacted, sub: "first emails approved and sent", icon: Mail, bg: "#F0EDFF", fg: "#4A31C8" },
    { label: "Opened", value: data.cases.filter((c) => c.lead.portal?.openedAt).length, sub: "opened their private link", icon: MousePointerClick, bg: "#E2F3FE", fg: "#0369A1" },
    { label: "Said yes", value: yes, sub: contacted ? `${Math.round((yes / contacted) * 100)}% of emailed` : "nobody emailed yet", icon: Handshake, bg: "#FFF3DC", fg: "#B45309" },
    { label: "Paid", value: paid, sub: `$${(paid * data.firm.fee).toLocaleString("en-US")} in demo payments`, icon: CircleDollarSign, bg: "#E3F8EF", fg: "#047857" },
  ];

  return (
    <>
      <Top title="Leads" sub="Former clients you've contacted, from first email to the courtroom" />
      <div className="content">
        <div className="grid-kpi">
          {kpis.map((k) => (
            <div key={k.label} className="card kpi">
              <div className="kpi-top">
                {k.label}
                <span className="kpi-icon" style={{ background: k.bg }}>
                  <k.icon size={17} color={k.fg} />
                </span>
              </div>
              <div className="kpi-value">{k.value}</div>
              <p>{k.sub}</p>
            </div>
          ))}
        </div>
        <section className="card">
          <div className="card-head">
            <div>
              <h2>Pipeline</h2>
              <p>Each card moves on its own as the client acts in the portal. Click one to open the case.</p>
            </div>
            <a className="btn small right" href="#/outreach">
              <Mail size={15} /> Outreach
            </a>
          </div>
          <div className="card-body">
            <div className="board">
              {LANES.map((lane) => {
                const cards = at(lane.stages);
                return (
                  <div key={lane.id} className="lane">
                    <div className="lane-head">
                      {lane.label}
                      <span className="nav-count num">{cards.length}</span>
                    </div>
                    {cards.map((c) => {
                      const best = bestOf(c);
                      const when = lastMove(c);
                      return (
                        <a key={c.caseId} className="lead" href={c.lead.stage === "paid" ? "#/petitions" : `#/cases/${c.caseId}`}>
                          <b>{nameOf(c)}</b>
                          <small>
                            {best ? REMEDY[best.finding.remedy] : "No result"}
                            {when && ` · ${fmtShort(when.slice(0, 10), asOf)}`}
                          </small>
                          <small style={{ color: "#4A31C8", fontWeight: 600 }}>{lane.id === "court" ? COURT_TEXT[c.lead.stage] : lane.next}</small>
                        </a>
                      );
                    })}
                    {cards.length === 0 && <small className="muted" style={{ padding: "4px" }}>None</small>}
                  </div>
                );
              })}
            </div>
            <p className="row-sub" style={{ margin: "12px 0 0" }}>
              {plural(data.cases.filter((c) => c.lead.canContact && !c.lead.outreach?.sentAt).length, "client")} with a result to offer haven't been emailed yet.
            </p>
          </div>
        </section>
      </div>
    </>
  );
}
