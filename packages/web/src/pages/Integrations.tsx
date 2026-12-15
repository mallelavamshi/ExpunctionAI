import type { ReactNode } from "react";
import { CreditCard, Database, FolderOpen, Landmark, Mail, Scale, Sparkles } from "lucide-react";
import type { Tone } from "../lib.ts";
import { Pill, Top, useApp } from "../ui.tsx";

type Item = { title: string; icon: ReactNode; tint: string; sub: ReactNode; tone: Tone; status: string; connect?: boolean; action?: ReactNode };

export function Integrations() {
  const { data } = useApp();
  const { nexusConfigured, dataFile } = data.firm;

  const items: Item[] = [
    {
      title: "Fireworks Nexus Auto",
      icon: <Sparkles size={16} color="#4A31C8" />,
      tint: "#F0EDFF",
      sub: 'Reads case PDFs, drafts outreach emails and client explanations, and proofreads petitions. Model "auto" picks a model for each call; no Anthropic key is sent, so calls stay on open models. The key is never shown here.',
      tone: nexusConfigured ? "green" : "pink",
      status: nexusConfigured ? "Connected" : "Key missing",
    },
    {
      title: "Eligibility rules",
      icon: <Scale size={16} color="#4A31C8" />,
      tint: "#F0EDFF",
      sub: "Texas Code of Criminal Procedure ch. 55A and Government Code ch. 411, subchapter E-1, written as code. No AI decides eligibility.",
      tone: "violet",
      status: "Built in",
    },
    {
      title: "Email",
      icon: <Mail size={16} color="#B45309" />,
      tint: "#FFF3DC",
      sub: "Approved emails are saved to the Inbox page and never sent. Connect an email provider to send them.",
      tone: "amber",
      status: "Demo outbox",
      connect: true,
    },
    {
      title: "Payments",
      icon: <CreditCard size={16} color="#B45309" />,
      tint: "#FFF3DC",
      sub: "No card details are collected. Connect a payment provider to take real payments.",
      tone: "amber",
      status: "Demo",
      connect: true,
    },
    {
      title: "Court e-filing",
      icon: <Landmark size={16} color="#4A5068" />,
      tint: "#F0F1F6",
      sub: "File petitions with the court yourself, then update the Court tracker.",
      tone: "grey",
      status: "Not connected",
      connect: true,
    },
    {
      title: "Case files",
      icon: <FolderOpen size={16} color="#0369A1" />,
      tint: "#E2F3FE",
      sub: "Reads folders of PDFs; open Import to read a new client's file.",
      tone: "blue",
      status: "Folder import",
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
      sub: (
        <>
          Confirmations, drafts, payments and court status are saved in <code className="mono">{dataFile}</code>.
        </>
      ),
      tone: "blue",
      status: "Local file",
    },
  ];

  return (
    <>
      <Top title="Integrations" sub="What Expunction AI connects to, and what is still a demo" />
      <div className="content">
        <section className="card">
          <div className="card-head">
            <div>
              <h2>Connections</h2>
              <p>Demo items keep everything inside the app</p>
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
                {it.connect && (
                  <button className="btn small" type="button" disabled title="Not available in the demo">
                    Connect
                  </button>
                )}
              </div>
            ))}
          </div>
        </section>
      </div>
    </>
  );
}
