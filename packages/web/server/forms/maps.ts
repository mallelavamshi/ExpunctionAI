/**
 * One map per form: how each of the form's fields (as forms/ready/index.json lists them) gets its
 * value from a FilingData. A test (test/forms-maps.test.ts) checks that every mapped name exists
 * in the index and that every field in the index is either mapped or listed here with a reason.
 *
 * A text entry's `fill` returns null when no trusted source gives the value; `blank` says what the
 * null means: "lawyer" (the default — the field shows as [<label>] until the lawyer fills it),
 * "cause"/"court" (the clerk assigns it at filing), or "none" (nothing applies — e.g. the form's
 * 2nd-offense slot when the arrest had one charge). Checkbox entries say when the box is ticked;
 * the "I do not have a …" boxes are never ticked by guess (they only ever return false). Radio
 * entries return the option's index in printed order, or null to leave the group unset.
 */
import type { FilingData, Sourced } from "./data.ts";
import crtAcr101 from "./maps/crt-acr-101.ts";
import crtAcr103 from "./maps/crt-acr-103.ts";
import crtAcr104 from "./maps/crt-acr-104.ts";
import crtAcr201 from "./maps/crt-acr-201.ts";
import crtAcr202 from "./maps/crt-acr-202.ts";
import crtAcr203 from "./maps/crt-acr-203.ts";
import crtExpu110 from "./maps/crt-expu-110.ts";
import cvExpu100 from "./maps/cv-expu-100.ts";
import firmAcquittalOrder from "./maps/firm-acquittal-order.ts";
import firmAcquittalPetition from "./maps/firm-acquittal-petition.ts";
import nd411072Letter from "./maps/nd-411-072-letter.ts";
import nd411072Order from "./maps/nd-411-072-order.ts";
import nd4110725Petition from "./maps/nd-411-0725-petition.ts";
import nd4110726Order from "./maps/nd-411-0726-order.ts";
import nd4110726Petition from "./maps/nd-411-0726-petition.ts";
import nd411073Petition from "./maps/nd-411-073-petition.ts";
import nd4110735Petition from "./maps/nd-411-0735-petition.ts";
import nd4110736Order from "./maps/nd-411-0736-order.ts";
import nd4110736Petition from "./maps/nd-411-0736-petition.ts";
import ndSharedOrder from "./maps/nd-shared-order.ts";

export type Blank = "lawyer" | "cause" | "court" | "none";

export type MapEntry =
  /** `copy` is 1 for the form itself; 2, 3… for the extra copies of the exhibit forms the packet
   *  makes for a case with several additional arrests (one exhibit per arrest). */
  | { label: string; section: string; fill: (d: FilingData, copy?: number) => Sourced | null; blank?: Blank }
  | { label: string; section: string; check: (d: FilingData, copy?: number) => boolean }
  | { label: string; section: string; radio: (d: FilingData, copy?: number) => number | null; options?: string[] };

export type FormMap = {
  fields: Record<string, MapEntry>;
  /** Every field the app doesn't fill, with why: the clerk's, a signature, the court's, or nothing of that kind in the file. */
  unmapped: Record<string, string>;
};

/** Form ids as forms/sources.json names them (the ready PDFs are forms/ready/<id>.pdf). */
export const FORM = {
  petitionDismissed: "crt-acr-101",
  petitionNotFiled: "cv-expu-100",
  exhibitDismissed: "crt-acr-104",
  exhibitNotFiled: "crt-acr-103",
  orderDismissed: "crt-acr-202",
  orderDismissedWithNotFiled: "crt-acr-203",
  orderNotFiled: "crt-acr-201",
  notice: "crt-expu-110",
  petitionAcquitted: "firm-acquittal-petition",
  orderAcquitted: "firm-acquittal-order",
  order411072: "04-20-2022-order-of-nondisclosure-sec-411-072",
  letter411072: "instructions-letter-for-order-of-nondisclosure-under-section-411072",
  petition4110725: "petition-for-nondisclosure-under-section-411-0725-2022",
  orderShared: "order-of-nondisclosure-under-section-4110725-411073-or-4110735-2022",
  petition4110726: "04-20-2022-petition-for-nondisclosure-under-section-411-0726-2022",
  order4110726: "order-of-nondisclosure-sec-411-0726-dwi-2022",
  petition411073: "04-26-2022-petition-for-nondisclosure-under-section-411-073-2022",
  petition4110735: "04-26-2022-petition-for-nondisclosure-under-section-411-0735-2022",
  petition4110736: "2nd-final-petition-for-nondisclosure-under-section-411-0736",
  order4110736: "04-26-2022-order-of-nondisclosure-sec-411-0736",
} as const;

export const MAPS: Record<string, FormMap> = {
  [FORM.petitionDismissed]: crtAcr101,
  [FORM.exhibitNotFiled]: crtAcr103,
  [FORM.exhibitDismissed]: crtAcr104,
  [FORM.orderNotFiled]: crtAcr201,
  [FORM.orderDismissed]: crtAcr202,
  [FORM.orderDismissedWithNotFiled]: crtAcr203,
  [FORM.notice]: crtExpu110,
  [FORM.petitionNotFiled]: cvExpu100,
  [FORM.orderAcquitted]: firmAcquittalOrder,
  [FORM.petitionAcquitted]: firmAcquittalPetition,
  [FORM.letter411072]: nd411072Letter,
  [FORM.order411072]: nd411072Order,
  [FORM.petition4110725]: nd4110725Petition,
  [FORM.order4110726]: nd4110726Order,
  [FORM.petition4110726]: nd4110726Petition,
  [FORM.petition411073]: nd411073Petition,
  [FORM.petition4110735]: nd4110735Petition,
  [FORM.order4110736]: nd4110736Order,
  [FORM.petition4110736]: nd4110736Petition,
  [FORM.orderShared]: ndSharedOrder,
};

/** A field's entry, or null when the form has no such field (maps may reference optional slots). */
export const mapFor = (formId: string, field: string): MapEntry | null => MAPS[formId]?.fields[field] ?? null;
