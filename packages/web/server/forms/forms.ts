/**
 * Which official forms make up a petition's packet, and every field of them resolved. Pure: no PDF
 * code, so the text rendering and the checks don't load pdf-lib (packet.ts fills the PDFs).
 */
import type { FilingData } from "./data.ts";
import { instanceKey, resolveFields, type FormInstance, type ResolvedField } from "./fields.ts";
import { FORM } from "./maps.ts";

/** The forms for a finding, in filing order (the spec's Stage 1 table). Exhibit copies come from packetForms. */
export function formsFor(d: FilingData): string[] {
  if (d.remedy === "expunction") {
    if (/55A\.002\b/.test(d.cite)) return [FORM.petitionAcquitted, FORM.notice, FORM.orderAcquitted];
    if (/55A\.052\b/.test(d.cite)) return [FORM.petitionNotFiled, FORM.notice, FORM.orderNotFiled];
    const withNotFiled = d.arrests.slice(1).some((a) => a.noneFiled);
    return [FORM.petitionDismissed, FORM.notice, withNotFiled ? FORM.orderDismissedWithNotFiled : FORM.orderDismissed];
  }
  if (/411\.072\b/.test(d.cite)) return [FORM.letter411072, FORM.order411072];
  if (/411\.0726\b/.test(d.cite)) return [FORM.petition4110726, FORM.order4110726];
  if (/411\.0736\b/.test(d.cite)) return [FORM.petition4110736, FORM.order4110736];
  if (/411\.0735\b/.test(d.cite)) return [FORM.petition4110735, FORM.orderShared];
  if (/411\.073\b/.test(d.cite)) return [FORM.petition411073, FORM.orderShared];
  return [FORM.petition4110725, FORM.orderShared];
}

/** Every form instance in the packet, with one exhibit form per additional arrest right after the petition. */
export function packetForms(d: FilingData): FormInstance[] {
  const [petition, ...rest] = formsFor(d);
  const exhibits: FormInstance[] = d.arrests.slice(1).map((a, i) => {
    const formId = a.noneFiled ? FORM.exhibitNotFiled : FORM.exhibitDismissed;
    // Copies are numbered per form id: the second CRT-ACR-104 is "crt-acr-104#2". `copy` in the
    // instance is the additional arrest it describes (1 = the first additional arrest).
    const nth = d.arrests.slice(1, i + 2).filter((x) => x.noneFiled === a.noneFiled).length;
    return { form: instanceKey(formId, nth), formId, copy: i + 1 };
  });
  return [{ form: petition!, formId: petition!, copy: 1 }, ...exhibits, ...rest.map((id) => ({ form: id, formId: id, copy: 1 }))];
}

/** Whether the case has disposition pages to attach as exhibits. */
export const hasExhibits = (d: FilingData) => d.arrests.some((a) => a.charges.some((c) => c.exhibits.length));

/** The packet's documents, in order: the cover letter to the clerk, each form by its key, then "exhibits" when there are any. */
export function packetDocuments(d: FilingData): string[] {
  return ["cover-letter", ...packetForms(d).map((f) => f.form), ...(hasExhibits(d) ? ["exhibits"] : [])];
}

/** Every field of every form in the packet, resolved. */
export function packetFields(d: FilingData, lawyer: Record<string, string>, causeNumber?: string): ResolvedField[] {
  return packetForms(d).flatMap((inst) => resolveFields(inst, d, lawyer, causeNumber));
}
