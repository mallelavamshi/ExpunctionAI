/**
 * The firm directory: the lawyer's bar number and the mailing and e-mail addresses of the agencies
 * a petition must name. The lawyer keeps it on the Firm settings page; petitions fill their blanks from it.
 */
export type AgencyAddress = { mail: string; email: string; source: string };

/** `agencies` is keyed by agencyKey(name). */
export type Directory = { barNumber: string; agencies: Record<string, AgencyAddress> };

export const emptyDirectory = (): Directory => ({ barNumber: "", agencies: {} });
