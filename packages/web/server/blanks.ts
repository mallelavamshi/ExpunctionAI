/**
 * The [blanks] left in a petition. Shared by the server and the page, so both agree on when a
 * petition can be marked ready. No imports: the page bundles this file.
 *
 * A petition's text is the plain-text rendering of its filled forms (server/forms/render.ts): a
 * form field still waiting for the lawyer reads [<its label>], the clerk's numbers read as the
 * clerk blanks below, and a nondisclosure keeps the attestation blank until the lawyer attests.
 */

/** The clerk assigns these when the petition is filed; they never block "ready". */
export const CLERK_BLANKS = ["[assigned by the district clerk]", "[court number, assigned at filing]"];

/** A nondisclosure's line for the lawyer's check of the client's whole criminal history. */
export const ATTEST_BLANK = "[lawyer to confirm against the client's full criminal history]";
export const ATTESTATION = "Counsel has reviewed Petitioner's criminal history as reported by the Texas Department of Public Safety.";

const BLANK = /\[[^\]\n]{2,120}\]/g;

/** Every [blank] left in a petition that the lawyer must fill before it is ready, ignoring clerk blanks. */
export function blanksBlockingReady(text: string): string[] {
  return (text.match(BLANK) ?? []).filter((b) => !CLERK_BLANKS.includes(b));
}

/** The clerk's blanks still in the text, filled at filing. */
export const clerkBlanksIn = (text: string): string[] => CLERK_BLANKS.filter((b) => text.includes(b));
