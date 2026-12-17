/**
 * The firm directory: the lawyer's bar number and the mailing and e-mail addresses of the agencies
 * a petition must name. The lawyer keeps it on the Firm settings page; petitions fill their blanks from it.
 */
export type AgencyAddress = { mail: string; email: string; source: string };

/** `agencies` is keyed by agencyKey(name). */
export type Directory = { barNumber: string; agencies: Record<string, AgencyAddress> };

export const emptyDirectory = (): Directory => ({ barNumber: "", agencies: {} });

/** One canonical key per agency name, so "HOUSTON POLICE DEPT" and "Houston Police Department" match. */
export function agencyKey(name: string): string {
  let s = name
    .toLowerCase()
    .replace(/[‘’‛`´]/g, "'")
    .replace(/[^a-z0-9'\s]+/g, " ")
    .replace(/\s+/g, " ")
    .trim()
    .replace(/^the\s+/, "");
  s = s
    .replace(/\bsheriff'?s(\s+office)?\b/g, "sheriff's office")
    .replace(/\bdept\b/g, "department")
    .replace(/\bpd\b$/, "police department")
    .replace(/\bso\b$/, "sheriff's office");
  return s.replace(/\s+/g, " ").trim();
}

/** The directory entry for an agency, or null when it is missing or lacks a mail or e-mail address. */
export function agencyAddress(dir: Directory, name: string): AgencyAddress | null {
  const a = dir.agencies[agencyKey(name)];
  if (!a) return null;
  const mail = a.mail.trim();
  const email = a.email.trim();
  if (!mail || !email) return null;
  return { mail, email, source: a.source };
}
