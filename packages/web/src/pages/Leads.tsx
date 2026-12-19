import { useState } from "react";
import { ChevronDown, Mail } from "lucide-react";
import type { CaseView, Stage } from "../api.ts";
import { stageGroups } from "../homeData.ts";
import { bestOf, dayOf, fmtShort, initials, nameOf, plural, REMEDY } from "../lib.ts";
import { Content, Top, useApp } from "../ui.tsx";
import { Funnel } from "./Home.tsx";

const COURT_TEXT: Partial<Record<Stage, string>> = {
  filed: "Filed, waiting",
  hearing_set: "Hearing set",
  granted: "Granted",
  denied: "Denied",
};

/** When the lead last moved, from the portal and outreach timestamps. */
function lastMove(c: CaseView): string | undefined {
  const p = c.lead.portal;
  return c.lead.payment?.at ?? p?.paidAt ?? p?.saidYesAt ?? p?.verifiedAt ?? p?.openedAt ?? c.lead.outreach?.sentAt;
}

/** What happens next for this client, in the open list. */
function nextFor(c: CaseView, fallback: string): string {
  if (c.lead.stage === "drafting") return c.lead.petitions.some((p) => p.status === "ready") ? "Approved, ready to file" : "Petition in progress";
  return COURT_TEXT[c.lead.stage] ?? fallback;
}

/** Where a click on a client takes the lawyer: the next thing to do for them. */
function hrefOf(c: CaseView): string {
  if (c.lead.stage === "paid") return "#/petitions";
  const p = c.lead.petitions[0];
  if (c.lead.stage === "drafting" && p) return `#/petitions/${encodeURIComponent(p.id)}`;
  return `#/cases/${c.caseId}`;
}

/** "#/leads?stage=paid" */
const stageFromHash = (hash: string): Stage | null => (new URLSearchParams(hash.split("?")[1] ?? "").get("stage") as Stage | null) ?? null;

export function Leads() {
  return (
    <>
      <Top title="Leads" sub="Former clients you've contacted, from first email to the judge's order" />
      <Content>
        <LeadsBoard initialStage={stageFromHash(location.hash)} />
      </Content>
    </>
  );
}

export function LeadsBoard({ initialStage = null }: { initialStage?: Stage | null }) {
  const { data, asOf } = useApp();
  const groups = stageGroups(data.cases);
  const [openId, setOpenId] = useState<Stage | null>(groups.some((g) => g.id === initialStage) ? initialStage : null);
  const open = groups.find((g) => g.id === openId);
  const notEmailed = data.cases.filter((c) => c.lead.canContact && c.lead.stage === "new").length;

  return (
    <>
      <Funnel />
      <section className="card">
        <div className="card-head">
          <div>
            <h2>Where clients stand now</h2>
            <p>Each client moves on their own as they act in the portal. Open a stage to see who is in it.</p>
          </div>
          <a className="btn small right" href="#/outreach">
            <Mail size={15} /> Outreach
          </a>
        </div>
        <div className="card-body">
          <div className="stage-tiles">
            {groups.map((g) => (
              <button
                key={g.id}
                type="button"
                className={`stage-tile${g.id === openId ? " open" : ""}`}
                aria-expanded={g.id === openId}
                aria-controls="stage-list"
                onClick={() => setOpenId(g.id === openId ? null : g.id)}
              >
                <span className="stage-tile-label">{g.label}</span>
                <b className="num">{g.cases.length}</b>
                <small>{g.next}</small>
                <ChevronDown size={14} className="stage-tile-chev" />
              </button>
            ))}
          </div>
          {open && (
            <div className="stage-list rows" id="stage-list" role="region" aria-label={`${open.label}: ${plural(open.cases.length, "client")}`}>
              {open.cases.map((c) => {
                const best = bestOf(c);
                const when = lastMove(c);
                return (
                  <a key={c.caseId} className="row" href={hrefOf(c)} style={{ color: "inherit" }}>
                    <span className="avatar">{initials(nameOf(c))}</span>
                    <div className="row-main">
                      <div className="row-title">{nameOf(c)}</div>
                      <div className="row-sub">
                        {best ? REMEDY[best.finding.remedy] : "No result"}
                        {when && ` · ${fmtShort(dayOf(when), asOf)}`}
                      </div>
                    </div>
                    <small className="stage-next">{nextFor(c, open.next)}</small>
                  </a>
                );
              })}
              {open.cases.length === 0 && <p className="empty">Nobody is at this stage.</p>}
            </div>
          )}
          {notEmailed > 0 && (
            <p className="row-sub" style={{ margin: "12px 0 0" }}>
              {plural(notEmailed, "client")} with a result to offer {notEmailed === 1 ? "hasn't" : "haven't"} been emailed yet. <a href="#/outreach">Open Outreach</a>
            </p>
          )}
        </div>
      </section>
    </>
  );
}
