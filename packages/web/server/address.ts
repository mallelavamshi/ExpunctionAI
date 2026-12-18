// A postal address split into the parts the forms print. Imports nothing, so the browser's own
// code (through identity.ts) can use it without pulling in the server.

export type Address = { street: string | null; city: string | null; state: string | null; zip: string | null };

/** The street types an address without commas is split after, as USPS abbreviates them and in full. */
const STREET_TYPE =
  "ST|STREET|AVE?|AVENUE|DR|DRIVE|RD|ROAD|LN|LANE|BLVD|BOULEVARD|CT|COURT|WAY|TRL|TRAIL|PKWY|PARKWAY|HWY|HIGHWAY|FWY|FREEWAY|LOOP|CIR|CIRCLE|PL|PLACE|XING|CROSSING|TER|TERRACE|PATH|RUN|ROW|SQ|SQUARE|PT|POINT|COVE|CV|BND|BEND|PASS|WALK|ALY|ALLEY|EXPY|EXPRESSWAY|PIKE|PLZ|PLAZA";
const NO_COMMAS = new RegExp(`^(\\d.*\\b(?:${STREET_TYPE})\\.?(?:\\s+(?:APT|UNIT|STE|SUITE|LOT|BLDG|#)\\s*#?[A-Z0-9-]+)?)\\s+([A-Z][A-Z .'-]*?)\\s+(TX|TEXAS|[A-Z]{2})\\s+(\\d{5}(?:-\\d{4})?)$`, "i");

/** Capitals as the forms print a name: "1209 W 34TH ST APT 4B" → "1209 W 34th St Apt 4B". */
const capitalized = (s: string) => (s === s.toUpperCase() ? s.toLowerCase().replace(/(^|[\s.'-])([a-z])/g, (_, a: string, b: string) => a + b.toUpperCase()).replace(/\b(\d+[a-z]?)\b/gi, (w) => (/^\d+[a-z]$/i.test(w) && !/^\d+(st|nd|rd|th)$/i.test(w) ? w.toUpperCase() : w)) : s);

/** "507 Pecan Crossing, Lake Jackson, TX 77566" → its parts; null when it doesn't parse (the parts stay blank). */
export function parseAddress(s: string): Address | null {
  const state = (v: string) => (v.toUpperCase() === "TEXAS" ? "TX" : v.toUpperCase());
  const m = /^(.+),\s*([^,]+),\s*(TX|Texas|[A-Z]{2})\.?\s+(\d{5}(?:-\d{4})?)\s*$/i.exec(s.trim());
  if (m) return { street: capitalized(m[1]!.trim()), city: capitalized(m[2]!.trim()), state: state(m[3]!), zip: m[4]! };
  // An arrest report's address, often in capitals and without commas: the street ends at its type.
  const n = NO_COMMAS.exec(s.trim().replace(/\s+/g, " "));
  if (!n) return null;
  return { street: capitalized(n[1]!), city: capitalized(n[2]!), state: state(n[3]!), zip: n[4]! };
}
