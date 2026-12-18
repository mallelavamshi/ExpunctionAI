/**
 * The petition as plain text: every filled value of every form in the packet, by form and section.
 * A field still waiting for the lawyer reads [<label>] and the clerk's numbers read as the clerk
 * blanks, so the "ready" check (blanksBlockingReady), the proofread and the clerk-blank rules work
 * on it unchanged. The PDF packet is the filing; this text is what the checks read.
 */
import { ATTEST_BLANK, ATTESTATION } from "../blanks.ts";
import { formTitle } from "./catalog.ts";
import type { FilingData } from "./data.ts";
import { CLERK_TEXT, type ResolvedField } from "./fields.ts";

export function renderPacketText(d: FilingData, fields: ResolvedField[], opts: { attested: boolean }): string {
  const lines: string[] = [
    "FILING PACKET - FOR ATTORNEY REVIEW - FICTIONAL TEST DATA",
    `${d.remedy === "expunction" ? "Expunction" : "Nondisclosure"} under ${d.cite}`,
    `Petitioner: ${d.petitioner.name?.value ?? "[Petitioner's full name]"}`,
  ];

  let form = "";
  let section = "";
  for (const f of fields) {
    if (f.form !== form) {
      form = f.form;
      section = "";
      lines.push("", `=== ${formTitle(form)} ===`);
    }
    const shown = show(f);
    if (shown === null) continue;
    if (f.section !== section) {
      section = f.section;
      lines.push(`-- ${section} --`);
    }
    lines.push(shown);
  }

  const exhibits = d.arrests.flatMap((a) => a.charges.map((c) => c.exhibit)).filter((e): e is NonNullable<typeof e> => !!e);
  const unique = [...new Map(exhibits.map((e) => [`${e.file}:${e.pages.join(",")}`, e])).values()];
  if (unique.length) {
    lines.push("", "=== Exhibits (copied from the case file) ===");
    unique.forEach((e, i) => lines.push(`Exhibit ${String.fromCharCode(65 + i)}: ${e.file}, page${e.pages.length > 1 ? "s" : ""} ${e.pages.join(", ")}`));
  }

  // A nondisclosure also rests on the client's whole criminal history (Gov't Code 411.074), which
  // only the lawyer can check against DPS: it stays a blank until the lawyer attests.
  if (d.remedy === "nondisclosure") lines.push("", "=== Counsel's review ===", opts.attested ? ATTESTATION : `Criminal history: ${ATTEST_BLANK}`);
  return lines.join("\n");
}

/** One field as a line of text, or null when there is nothing to show (an unticked box, a slot that doesn't apply). */
function show(f: ResolvedField): string | null {
  if (f.kind === "check") return f.value === "Yes" ? `[x] ${f.label}` : null;
  if (f.kind === "radio") return f.value ? `${f.label}: option ${f.value}` : null;
  if (f.value) return `${f.label}: ${f.value}`;
  if (f.clerk) return `${f.label}: ${CLERK_TEXT[f.clerk]}`;
  if (f.blank) return `${f.label}: [${f.label.replace(/[[\]]/g, "")}]`;
  return null;
}
