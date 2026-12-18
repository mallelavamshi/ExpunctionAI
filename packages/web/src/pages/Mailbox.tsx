import { Mail } from "lucide-react";
import { dayOf, fmtShort, initials, plural, nameOf, withPortalLinks } from "../lib.ts";
import { Content, Top, useApp } from "../ui.tsx";

/** The body with its private link as a real link, opening the client's portal page. */
export function EmailBody({ text }: { text: string }) {
  return (
    <div className="email">
      {withPortalLinks(text, location.origin).map((p, i) =>
        typeof p === "string" ? (
          p
        ) : (
          <a key={i} href={`/app/#/portal/${p.token}`} target="_blank" rel="noreferrer">
            {p.url}
          </a>
        ),
      )}
    </div>
  );
}

/** One client's emails as they see them: from the firm, subject, date, body, private link. */
export function Mailbox({ caseId }: { caseId?: string }) {
  const { data, asOf } = useApp();
  const sent = data.firm.messages.filter((m) => m.direction === "out" && m.channel === "email");
  const emailed = new Set(sent.map((m) => m.caseId));
  const clients = data.cases.filter((c) => emailed.has(c.caseId));
  const open = (caseId ? clients.find((c) => c.caseId === caseId) : undefined) ?? clients[0];
  const emails = sent.filter((m) => m.caseId === open?.caseId);

  return (
    <>
      <Top title="Client mailbox" sub="Each client's emails as they see them, with the private link they click" />
      <Content>
        {clients.length === 0 ? (
          <div className="card empty">No emails yet. Approve a draft in Outreach and it arrives here.</div>
        ) : (
          <div className="mail-split">
            <nav className="card mail-list" aria-label="Clients emailed">
              {clients.map((c) => (
                <a key={c.caseId} className={`row${c.caseId === open?.caseId ? " on" : ""}`} href={`#/mailbox/${c.caseId}`} aria-current={c.caseId === open?.caseId ? "page" : undefined}>
                  <span className="avatar">{initials(nameOf(c))}</span>
                  <span className="row-main">
                    <span className="row-title" style={{ display: "block" }}>
                      {nameOf(c)}
                    </span>
                    <span className="row-sub" style={{ display: "block" }}>
                      {c.lead.email}
                    </span>
                  </span>
                </a>
              ))}
            </nav>
            <section className="card">
              <div className="card-head">
                <div>
                  <h2>{nameOf(open!)}</h2>
                  <p>
                    {open!.lead.email} · {plural(emails.length, "email")}
                  </p>
                </div>
                <span className="row-icon right" style={{ background: "#E3F6F2" }}>
                  <Mail size={17} color="#0B9F8A" />
                </span>
              </div>
              <div className="mail-thread">
                {emails.map((m) => (
                  <article key={m.id} className="mail-msg">
                    <div className="email-subject">{m.subject}</div>
                    <div className="row-sub">
                      From {data.firm.firm.name} to {open!.lead.email} · {fmtShort(dayOf(m.at), asOf)}{" "}
                      {new Date(m.at).toLocaleTimeString([], { hour: "numeric", minute: "2-digit" })}
                    </div>
                    <EmailBody text={m.body} />
                  </article>
                ))}
                {emails.length === 0 && <p className="empty">No emails for this client yet.</p>}
              </div>
            </section>
          </div>
        )}
      </Content>
    </>
  );
}
