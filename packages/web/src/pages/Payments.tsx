import type { ReactNode } from "react";
import { BadgeDollarSign, CircleDollarSign, Hourglass, Receipt, TriangleAlert } from "lucide-react";
import { dayOf, fmtDay, initials, plural, nameOf } from "../lib.ts";
import { Content, Pill, Top, useApp } from "../ui.tsx";

const dollars = (n: number) => `$${n.toLocaleString("en-US")}`;

function Kpi({ label, icon, tint, value, sub }: { label: string; icon: ReactNode; tint: string; value: ReactNode; sub: string }) {
  return (
    <section className="card kpi">
      <div className="kpi-top">
        <span>{label}</span>
        <span className="kpi-icon" style={{ background: tint }}>
          {icon}
        </span>
      </div>
      <div className="kpi-value">{value}</div>
      <p>{sub}</p>
    </section>
  );
}

export function Payments() {
  const { data } = useApp();
  const { payments, fee, channels } = data.firm;
  const viaStripe = channels.payments === "stripe";
  const methodLabel = (m: string) => ({ stripe: "Stripe", check: "Check", cash: "Cash", waived: "Fee waived" })[m] ?? "In-app checkout";
  const byCase = new Map(data.cases.map((c) => [c.caseId, c]));
  const shown = [...payments].sort((a, b) => b.at.localeCompare(a.at));
  const collected = payments.reduce((n, p) => n + p.amount, 0);
  const waiting = data.cases.filter((c) => c.lead.stage === "said_yes").length;

  return (
    <>
      <Top title="Payments" sub="Flat-fee payments: in the client portal, or a check, cash or waiver you recorded" />
      <Content>
        <div className="box amber" style={{ marginTop: 0 }}>
          <div className="box-title">
            <TriangleAlert size={16} /> {viaStripe ? "Stripe" : "In-app checkout"}
          </div>
          <p style={{ margin: "4px 0 0" }}>
            {viaStripe
              ? "The portal sends clients to Stripe Checkout; the payment is recorded here when Stripe confirms it."
              : "Checkout in the client portal records each payment. Card details are never asked for."}
          </p>
        </div>
        <div className="grid-kpi">
          <Kpi label="Collected" icon={<CircleDollarSign size={17} color="#047857" />} tint="#E3F8EF" value={dollars(collected)} sub="All payments so far" />
          <Kpi label="Payments" icon={<Receipt size={17} color="#0B9F8A" />} tint="#E3F6F2" value={payments.length} sub={`From ${plural(new Set(payments.map((p) => p.caseId)).size, "client")}`} />
          <Kpi label="Waiting to pay" icon={<Hourglass size={17} color="#B45309" />} tint="#FFF3DC" value={waiting} sub={`${dollars(waiting * fee)} still to come`} />
          <Kpi label="Flat fee" icon={<BadgeDollarSign size={17} color="#0369A1" />} tint="#E2F3FE" value={dollars(fee)} sub="per petition, set by the firm" />
        </div>
        <section className="card">
          <div className="card-head">
            <div>
              <h2>All payments</h2>
              <p>Newest first</p>
            </div>
          </div>
          <div className="table-wrap">
            <table className="t">
              <thead>
                <tr>
                  <th style={{ width: "14%" }}>Date</th>
                  <th style={{ width: "28%" }}>Client</th>
                  <th style={{ width: "12%" }}>Amount</th>
                  <th style={{ width: "12%" }}>Method</th>
                  <th style={{ width: "34%" }}>Note</th>
                </tr>
              </thead>
              <tbody>
                {shown.map((p) => {
                  const c = byCase.get(p.caseId);
                  const name = c ? nameOf(c) : p.caseId;
                  return (
                    <tr key={p.id}>
                      <td className="num">{fmtDay(dayOf(p.at))}</td>
                      <td>
                        <a className="who" href={`#/cases/${p.caseId}`}>
                          <span className="avatar">{initials(name)}</span>
                          {name}
                        </a>
                      </td>
                      <td className="num">{dollars(p.amount)}</td>
                      <td>
                        <Pill tone={p.method === "stripe" ? "violet" : "grey"}>{methodLabel(p.method)}</Pill>
                      </td>
                      <td>{p.note || "—"}</td>
                    </tr>
                  );
                })}
                {shown.length === 0 && (
                  <tr>
                    <td colSpan={5} className="empty">
                      No payments yet. Payments appear here when a client says yes in the portal.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </section>
      </Content>
    </>
  );
}
