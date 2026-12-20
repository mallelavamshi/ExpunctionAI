import { useState } from "react";
import { CircleDollarSign, Handshake, Lock, Mail, MousePointerClick, ShieldCheck } from "lucide-react";
import { call, type Message } from "../api.ts";
import { dayOf, fmtShort, nameOf } from "../lib.ts";
import { Content, Pill, Top, useApp } from "../ui.tsx";
import { EmailBody } from "./Mailbox.tsx";

function iconFor(m: Message) {
  if (m.direction === "out") return { icon: Mail, bg: "#E3F6F2", fg: "#0B9F8A" };
  if (/payment/i.test(m.subject)) return { icon: CircleDollarSign, bg: "#E3F8EF", fg: "#047857" };
  if (/said yes/i.test(m.subject)) return { icon: Handshake, bg: "#FFF3DC", fg: "#B45309" };
  if (/locked/i.test(m.subject)) return { icon: Lock, bg: "#FDE9E5", fg: "#D4351C" };
  if (/confirmed/i.test(m.subject)) return { icon: ShieldCheck, bg: "#E2F3FE", fg: "#0369A1" };
  return { icon: MousePointerClick, bg: "#F0F1F6", fg: "#4A5068" };
}

export function InboxPage() {
  const { data, asOf, recheck } = useApp();
  const [tab, setTab] = useState<"in" | "out">("in");
  const [open, setOpen] = useState<string | null>(null);
  const byCase = new Map(data.cases.map((c) => [c.caseId, c]));
  const shown = data.firm.messages.filter((m) => m.direction === tab);
  const unread = data.firm.messages.filter((m) => m.direction === "in" && !m.read);

  const markRead = (ids: string[]) => {
    if (ids.length) void call("POST", "/api/messages/read", { ids }).then(recheck);
  };

  return (
    <>
      <Top title="Inbox" sub="What clients did in the portal, and the emails you approved">
        {unread.length > 0 && (
          <button className="btn" type="button" onClick={() => markRead(unread.map((m) => m.id))}>
            Mark all read
          </button>
        )}
      </Top>
      <Content>
        <section className="card">
          <div className="tabs" role="tablist">
            <button type="button" role="tab" className="tab" aria-selected={tab === "in"} onClick={() => setTab("in")}>
              Client activity <span className="count num">{unread.length || data.firm.messages.filter((m) => m.direction === "in").length}</span>
            </button>
            <button type="button" role="tab" className="tab" aria-selected={tab === "out"} onClick={() => setTab("out")}>
              Sent <span className="count num">{data.firm.messages.filter((m) => m.direction === "out").length}</span>
            </button>
          </div>
          <div className="rows" data-tour="inbox">
            {shown.map((m) => {
              const c = byCase.get(m.caseId);
              const ic = iconFor(m);
              const isOpen = open === m.id;
              return (
                <div key={m.id}>
                  <button
                    type="button"
                    className="row"
                    style={{ width: "100%", border: "none", borderTop: "1px solid var(--line)", background: isOpen ? "#F4FAF9" : "#fff", textAlign: "left" }}
                    onClick={() => {
                      setOpen(isOpen ? null : m.id);
                      if (!m.read) markRead([m.id]);
                    }}
                  >
                    <span className="row-icon" style={{ background: ic.bg }}>
                      <ic.icon size={16} color={ic.fg} />
                    </span>
                    <span className="row-main">
                      <span className="row-title" style={{ display: "block", fontWeight: m.read ? 500 : 700 }}>
                        {m.subject}
                      </span>
                      <span className="row-sub" style={{ display: "block" }}>
                        {c ? nameOf(c) : m.caseId}
                        {m.to && ` · to ${m.to}`} · {fmtShort(dayOf(m.at), asOf)} {new Date(m.at).toLocaleTimeString([], { hour: "numeric", minute: "2-digit" })}
                      </span>
                    </span>
                    {!m.read && <Pill tone="violet">New</Pill>}
                  </button>
                  {isOpen && (
                    <div style={{ padding: "0 18px 16px 64px" }}>
                      <EmailBody text={m.body} />
                      {m.direction === "out" && (
                        <p className="row-sub" style={{ marginTop: 8 }}>
                          Delivered to the client mailbox ·{" "}
                          <a href={`#/mailbox/${m.caseId}`}>open {c ? c.lead.firstName : "the client"}'s mailbox</a>
                        </p>
                      )}
                      {c && (
                        <a className="btn small" style={{ marginTop: 8 }} href={`#/cases/${c.caseId}`}>
                          Open case
                        </a>
                      )}
                    </div>
                  )}
                </div>
              );
            })}
            {shown.length === 0 && <p className="empty">{tab === "in" ? "No client activity yet. It shows up here when a client opens their link." : "Nothing sent yet. Approve a draft on the Outreach page."}</p>}
          </div>
        </section>
      </Content>
    </>
  );
}
