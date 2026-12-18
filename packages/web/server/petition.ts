/**
 * Petitions are the official court forms, filled from the judged facts only (server/forms/). No AI
 * writes them: Nexus Auto only proofreads the plain-text rendering afterwards (server/ai.ts).
 * Anything the documents, the identity facts, the directory and the firm don't give stays empty
 * for the lawyer, never guessed; the rendering shows it as a [blank].
 *
 * Expunction content follows Tex. Code Crim. Proc. art. 55A.253(a): the person's name, sex, race,
 * date of birth, driver's license and social security numbers and address at arrest; the offense;
 * the offense date; the arrest date; county (and city) of arrest; arresting agency; case number and
 * court; and every agency believed to hold records, with addresses. The TexasLawHelp and OCA forms
 * ask for exactly that, field by field.
 */
import type { ArrestSummary, CaseJudgment, ChargeSummary } from "@expunction/judge";
import { ATTEST_BLANK, ATTESTATION } from "./blanks.ts";
import { titleCase, withoutOri } from "./directory.ts";
import { filingData, type FilingData, type FilingInput } from "./forms/data.ts";
import type { ResolvedField } from "./forms/fields.ts";
import { packetFields, packetForms } from "./forms/forms.ts";
import { renderPacketText } from "./forms/render.ts";

export { titleCase };
export { ATTEST_BLANK, ATTESTATION, blanksBlockingReady, CLERK_BLANKS } from "./blanks.ts";
export { LEVEL } from "./forms/data.ts";

/** The attestation's text change on a petition drafted before the forms (its text was written once and kept). */
export function withAttestation(text: string): string {
  return text.replace(ATTEST_BLANK, ATTESTATION);
}

/** Puts the clerk's cause number into a petition drafted before the forms. */
export function withCauseNumber(text: string, causeNumber: string): string {
  return text.replace("[assigned by the district clerk]", causeNumber);
}

/** The city of arrest when a city's own police department made it ("Houston Police Dept" → "Houston"). */
export function cityOfArrest(agency: string | null): string | null {
  const m = agency ? /^(.+?)\s+police\s+(department|dept\.?)$/i.exec(withoutOri(agency)) : null;
  if (!m || /universit|college|\bisd\b|school|airport|transit|metro|county|state/i.test(m[1]!)) return null;
  return titleCase(m[1]!);
}

export function findCharge(j: CaseJudgment, chargeId: string): { arrest: ArrestSummary; charge: ChargeSummary } | null {
  for (const arrest of j.arrests) for (const charge of arrest.charges) if (charge.id === chargeId) return { arrest, charge };
  return null;
}

/** A petition's packet, worked out: the data, the forms in filing order, every field and the plain-text rendering. */
export type PetitionPacket = { data: FilingData; forms: string[]; fields: ResolvedField[]; text: string };

/** What a petition holds that changes the packet: the lawyer's field changes, the attestation and the filed cause number. */
export type PetitionState = { fields: Record<string, string>; attested: boolean; causeNumber?: string };

export function petitionPacket(input: FilingInput, state: PetitionState): PetitionPacket {
  const data = filingData(input);
  const fields = packetFields(data, state.fields, state.causeNumber);
  return { data, forms: packetForms(data).map((f) => f.form), fields, text: renderPacketText(data, fields, { attested: state.attested }) };
}
