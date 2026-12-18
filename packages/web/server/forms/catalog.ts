/** Each fillable form's number and title, as forms/sources.json lists them (and the firm's own two). */
import { FORM } from "./maps.ts";

export type FormInfo = { number: string | null; title: string; publisher: string };

export const CATALOG: Record<string, FormInfo> = {
  [FORM.petitionDismissed]: { number: "CRT-ACR-101", title: "Petition for Expunction of Criminal Records (Charges dismissed or quashed)", publisher: "TexasLawHelp.org" },
  [FORM.petitionNotFiled]: { number: "CV-EXPU-100", title: "Petition for Expunction of Criminal Records (No charges filed)", publisher: "TexasLawHelp.org" },
  [FORM.exhibitDismissed]: { number: "CRT-ACR-104", title: "Additional Arrest Exhibit (Charges dismissed or quashed)", publisher: "TexasLawHelp.org" },
  [FORM.exhibitNotFiled]: { number: "CRT-ACR-103", title: "Additional Arrest Exhibit (No charges filed)", publisher: "TexasLawHelp.org" },
  [FORM.orderDismissed]: { number: "CRT-ACR-202", title: "Order Granting Expunction of Criminal Records (Dismissed or quashed)", publisher: "TexasLawHelp.org" },
  [FORM.orderDismissedWithNotFiled]: { number: "CRT-ACR-203", title: "Order Granting Expunction (Dismissed or quashed, with additional arrests where no charges were filed)", publisher: "TexasLawHelp.org" },
  [FORM.orderNotFiled]: { number: "CRT-ACR-201", title: "Order Granting Expunction of Criminal Records (Charges not filed)", publisher: "TexasLawHelp.org" },
  [FORM.notice]: { number: "CRT-Expu-110", title: "Notice of Expunction Hearing", publisher: "TexasLawHelp.org" },
  [FORM.petitionAcquitted]: { number: null, title: "Petition for Expunction of Criminal Records (Acquittal), Quintavalle Defense Law's own form", publisher: "Quintavalle Defense Law" },
  [FORM.orderAcquitted]: { number: null, title: "Order Granting Expunction of Criminal Records (Acquittal), Quintavalle Defense Law's own form", publisher: "Quintavalle Defense Law" },
  [FORM.order411072]: { number: null, title: "Order of Nondisclosure, Gov't Code 411.072", publisher: "Texas Office of Court Administration" },
  [FORM.letter411072]: { number: null, title: "Letter asking for an order of nondisclosure under 411.072", publisher: "Texas Office of Court Administration" },
  [FORM.petition4110725]: { number: null, title: "Petition for Order of Nondisclosure under 411.0725", publisher: "Texas Office of Court Administration" },
  [FORM.orderShared]: { number: null, title: "Order of Nondisclosure under 411.0725, 411.073 or 411.0735", publisher: "Texas Office of Court Administration" },
  [FORM.petition4110726]: { number: null, title: "Petition for Order of Nondisclosure under 411.0726", publisher: "Texas Office of Court Administration" },
  [FORM.order4110726]: { number: null, title: "Order of Nondisclosure under 411.0726 (DWI)", publisher: "Texas Office of Court Administration" },
  [FORM.petition411073]: { number: null, title: "Petition for Order of Nondisclosure under 411.073", publisher: "Texas Office of Court Administration" },
  [FORM.petition4110735]: { number: null, title: "Petition for Order of Nondisclosure under 411.0735", publisher: "Texas Office of Court Administration" },
  [FORM.petition4110736]: { number: null, title: "Petition for Order of Nondisclosure under 411.0736", publisher: "Texas Office of Court Administration" },
  [FORM.order4110736]: { number: null, title: "Order of Nondisclosure under 411.0736", publisher: "Texas Office of Court Administration" },
};

/** "CRT-ACR-101 Petition for Expunction …", or the title alone; a second exhibit copy says so. */
export function formTitle(form: string): string {
  const [id, copy] = form.split("#");
  const info = CATALOG[id!];
  const base = info ? (info.number ? `${info.number} ${info.title}` : info.title) : id!;
  return copy ? `${base} (copy ${copy})` : base;
}
