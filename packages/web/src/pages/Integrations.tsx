import type { ReactNode } from "react";
import { CreditCard, Database, FileArchive, FolderOpen, Landmark, Mail, Scale, Sparkles } from "lucide-react";
import type { Tone } from "../lib.ts";
import { Content, Pill, Top, useApp } from "../ui.tsx";

type Item = { title: string; icon: ReactNode; tint: string; sub: ReactNode; tone: Tone; status: string; action?: ReactNode };

export function Integrations() {
  const { data } = useApp();
  const { nexusConfigured, channels } = data.firm;

  const items: Item[] = [
    {
      title: "Fireworks Nexus Auto",
      icon: <Sparkles size={16} color="#0B9F8A" />,
      tint: "#E3F6F2",
      sub: 'Reads case PDFs, drafts outreach emails and client explanations, and proofreads petitions. Model "auto" picks a model for each call; no Anthropic key is sent, so calls stay on open models. The key is never shown here.',
      tone: nexusConfigured ? "green" : "pink",
      status: nexusConfigured ? "Connected" : "Key missing",
    },
    {
      title: "Eligibility rules",
      icon: <Scale size={16} color="#0B9F8A" />,
      tint: "#E3F6F2",
      sub: "Texas Code of Criminal Procedure ch. 55A and Government Code ch. 411, subchapter E-1, written as code. No AI decides eligibility.",
      tone: "violet",
      status: "Built in",
    },
    {
      title: "Email",
      icon: <Mail size={16} color="#B45309" />,
      tint: "#FFF3DC",
      sub: (
        <>
          Approved outreach is delivered to the client's in-app mailbox.{" "}
          {channels.email === "resend" ? "Real email goes out through Resend." : "To send real email, set RESEND_API_KEY and EMAIL_FROM as Worker secrets."}
        </>
      ),
      tone: channels.email === "resend" ? "green" : "amber",
      status: channels.email === "resend" ? "Resend" : "Built in · in-app mailbox",
    },
    {
      title: "Payments",
      icon: <CreditCard size={16} color="#B45309" />,
      tint: "#FFF3DC",
      sub: (
        <>
          {channels.payments === "stripe"
            ? "The portal's checkout runs through Stripe Checkout."
            : "Checkout in the portal records the flat fee; no card details are collected. To take real payments, set STRIPE_SECRET_KEY and STRIPE_WEBHOOK_SECRET."}
        </>
      ),
      tone: channels.payments === "stripe" ? "green" : "amber",
      status: channels.payments === "stripe" ? "Stripe" : "Built in · in-app checkout",
    },
    {
      title: "Court e-filing",
      icon: <Landmark size={16} color="#4A5068" />,
      tint: "#F0F1F6",
      sub: "The lawyer files the petition through eFileTexas and records the cause number and orders in the Court tracker.",
      tone: "grey",
      status: "Filed by the lawyer, tracked here",
    },
    {
      title: "Case files",
      icon: <FolderOpen size={16} color="#0369A1" />,
      tint: "#E2F3FE",
      sub: "Reads folders of PDFs; open Import to read a new client's file.",
      tone: "blue",
      status: "Prepared PDFs, read in Import",
      action: (
        <a className="btn small" href="#/import">
          Open Import
        </a>
      ),
    },
    {
      title: "Firm records",
      icon: <Database size={16} color="#0369A1" />,
      tint: "#E2F3FE",
      sub: "Confirmations, drafts, payments and court status are kept in Cloudflare D1, in this browser's private copy of the firm.",
      tone: "blue",
      status: "Cloudflare D1",
    },
    {
      title: "Files",
      icon: <FileArchive size={16} color="#0369A1" />,
      tint: "#E2F3FE",
      sub: "Each client's PDFs and the prepared pages for unread clients are kept in Cloudflare R2.",
      tone: "blue",
      status: "Cloudflare R2",
    },
  ];

  return (
    <>
      <Top title="Integrations" sub="What Expunction AI connects to, and how" />
      <Content>
        <section className="card">
          <div className="card-head">
            <div>
              <h2>Connections</h2>
              <p>Each channel is built in, or switches to its provider when the key is set</p>
            </div>
          </div>
          <div className="rows">
            {items.map((it) => (
              <div key={it.title} className="row">
                <span className="row-icon" style={{ background: it.tint }}>
                  {it.icon}
                </span>
                <span className="row-main">
                  <div className="row-title">{it.title}</div>
                  <div className="row-sub">{it.sub}</div>
                </span>
                <Pill tone={it.tone}>{it.status}</Pill>
                {it.action}
              </div>
            ))}
          </div>
        </section>
      </Content>
    </>
  );
}
