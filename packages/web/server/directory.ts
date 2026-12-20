/**
 * The firm directory: the lawyer's bar number and the mailing and e-mail addresses of the agencies
 * a petition must name. The lawyer keeps it on the Firm settings page; petitions fill their blanks from it.
 */
/** `mail` is the address as it goes on the envelope, starting with the office's own name (e.g. "Harris County Clerk, P.O. Box 1525, Houston, TX 77251-1525"). `email` may be "". */
export type AgencyAddress = { mail: string; email: string; source: string };

/** `agencies` is keyed by agencyKey(name). */
export type Directory = { barNumber: string; agencies: Record<string, AgencyAddress> };

export const emptyDirectory = (): Directory => ({ barNumber: "", agencies: {} });

/** One canonical key per agency name, so "HOUSTON POLICE DEPT" and "Houston Police Department" match. */
/** An agency's name without the ORI code a DPS printout adds, e.g. "SUGAR LAND POLICE DEPT (TX0790200)". */
export function withoutOri(name: string): string {
  return name.replace(/\s*\(\s*[A-Za-z]{2}[0-9A-Za-z]{7}\s*\)\s*$/, "").trim();
}

export function agencyKey(name: string): string {
  let s = withoutOri(name)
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

/** The directory entry for an agency, or null when it is missing or has no mailing address. The e-mail may be "": many agencies publish none. */
export function agencyAddress(dir: Directory, name: string): AgencyAddress | null {
  const a = dir.agencies[agencyKey(name)];
  if (!a) return null;
  const mail = a.mail.trim();
  const email = a.email.trim();
  if (!mail) return null;
  return { mail, email, source: a.source };
}

/** "DEVON MCALLISTER" → "Devon McAllister", "SEAN O'BRIEN" → "Sean O'Brien"; a possessive stays lower case ("Sheriff's"). */
export function titleCase(s: string): string {
  return s
    .toLowerCase()
    .replace(/(^|[^a-z0-9'])([a-z])/g, (_, pre: string, ch: string) => pre + ch.toUpperCase())
    .replace(/\b([OD])'([a-z])/g, (_, o: string, ch: string) => `${o}'${ch.toUpperCase()}`)
    .replace(/\bMc([a-z])/g, (_, ch: string) => `Mc${ch.toUpperCase()}`)
    .replace(/\bDept\b/, "Department");
}
