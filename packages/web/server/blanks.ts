/**
 * The [blanks] left in a petition. Shared by the server and the page, so both agree on when a
 * petition can be marked ready. No imports: the page bundles this file.
 */

/** The clerk assigns these when the petition is filed; they never block "ready". */
export const CLERK_BLANKS = ["[assigned by the district clerk]", "[court number, assigned at filing]"];

const BLANK = /\[[^\]\n]{2,120}\]/g;

/** Every [blank] left in a petition that the lawyer must fill before it is ready, ignoring clerk blanks. */
export function blanksBlockingReady(text: string): string[] {
  return (text.match(BLANK) ?? []).filter((b) => !CLERK_BLANKS.includes(b));
}

/** The clerk's blanks still in the text, filled at filing. */
export const clerkBlanksIn = (text: string): string[] => CLERK_BLANKS.filter((b) => text.includes(b));
