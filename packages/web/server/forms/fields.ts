/**
 * Every field of a petition's packet with its value and where it came from: the map's value from
 * the FilingData, then the lawyer's change over it, and the clerk's cause number once filed. The
 * packet (packet.ts), the plain-text rendering the proofread and "ready" checks read (render.ts)
 * and the fields API all work from this one list.
 */
import { CLERK_BLANKS } from "../blanks.ts";
import type { FilingData } from "./data.ts";
import { MAPS, type MapEntry } from "./maps.ts";

/** fact / directory / firm / client: from the case, the firm directory, the firm or the client's page. lawyer: the lawyer typed it. clerk: assigned at filing. empty: nothing yet. */
export type FieldSource = "fact" | "directory" | "firm" | "client" | "lawyer" | "clerk" | "empty";

export type ResolvedField = {
  /** The form instance: the form id, or "<id>#2", "#3" for further copies of an exhibit form. */
  form: string;
  formId: string;
  name: string;
  /** "<form>/<name>": how the lawyer's changes are keyed. */
  key: string;
  label: string;
  section: string;
  kind: "text" | "check" | "radio";
  /** Text as typed; "Yes"/"Off" for a checkbox; the option's number in printed order ("1", "2"…) or "" for a radio group. */
  value: string;
  /** A radio group's options as the form prints them, in order. */
  options?: string[];
  source: FieldSource;
  quote?: string;
  /** Empty and needed from the lawyer: shown as [label] and blocks "ready". */
  blank: boolean;
  /** "cause" / "court" when it's the clerk's number, filled at filing. */
  clerk?: "cause" | "court";
  /** Empty because nothing of the kind applies (a 2nd-offense slot for an arrest with one charge). */
  optional: boolean;
};

/** A form in the packet, and which copy (exhibit forms repeat once per additional arrest). */
export type FormInstance = { form: string; formId: string; copy: number };

export const instanceKey = (formId: string, copy: number) => (copy > 1 ? `${formId}#${copy}` : formId);

export function resolveFields(instance: FormInstance, data: FilingData, lawyer: Record<string, string>, causeNumber?: string): ResolvedField[] {
  const map = MAPS[instance.formId];
  if (!map) return [];
  const resolved = Object.entries(map.fields).map(([name, entry]) => resolveOne(instance, name, entry, data, lawyer, causeNumber));
  // A charge slot the case doesn't use ("2nd offense charged" left empty) asks nothing of the lawyer:
  // its other fields (dates, court, cause number) are optional too.
  const unused = new Set(
    resolved.filter((f) => f.kind === "text" && !f.value && /^(2nd|3rd|4th) offense charged$/.test(f.label)).map((f) => f.label.split(" ")[0]!),
  );
  if (!unused.size) return resolved;
  return resolved.map((f) => {
    const ordinal = /^(\d+(?:st|nd|rd|th)) offense\b/.exec(f.label)?.[1];
    return f.blank && ordinal && unused.has(ordinal) ? { ...f, blank: false, optional: true } : f;
  });
}

function resolveOne(inst: FormInstance, name: string, entry: MapEntry, data: FilingData, lawyer: Record<string, string>, causeNumber?: string): ResolvedField {
  const key = `${inst.form}/${name}`;
  const base = { form: inst.form, formId: inst.formId, name, key, label: entry.label, section: entry.section };
  const typed = lawyer[key];

  if ("check" in entry) {
    const value = typed !== undefined ? (typed === "Yes" ? "Yes" : "Off") : entry.check(data, inst.copy) ? "Yes" : "Off";
    return { ...base, kind: "check", value, source: typed !== undefined ? "lawyer" : "fact", blank: false, optional: false };
  }
  if ("radio" in entry) {
    const picked = entry.radio(data, inst.copy);
    const value = typed !== undefined ? typed : picked === null ? "" : String(picked + 1);
    return { ...base, kind: "radio", value, ...(entry.options ? { options: entry.options } : {}), source: typed !== undefined ? "lawyer" : picked === null ? "empty" : "fact", blank: false, optional: true };
  }

  // Order: the lawyer's own text, then the cause number filed with the clerk, then the case's value,
  // then the clerk's blank. (A nondisclosure is filed in the original criminal cause, so its
  // caption starts with the case's own number and takes the filed number once there is one.)
  const clerk = entry.blank === "cause" || entry.blank === "court" ? entry.blank : undefined;
  const withClerk = clerk ? { clerk } : {};
  if (typed !== undefined && typed.trim()) return { ...base, kind: "text", value: typed.trim(), source: "lawyer", blank: false, optional: false, ...withClerk };
  if (clerk === "cause" && causeNumber) return { ...base, kind: "text", value: causeNumber, source: "clerk", blank: false, optional: false, clerk };

  const v = entry.fill(data, inst.copy);
  if (v && v.value.trim()) return { ...base, kind: "text", value: v.value.trim(), source: v.origin, ...(v.quote ? { quote: v.quote } : {}), blank: false, optional: false, ...withClerk };
  if (clerk) return { ...base, kind: "text", value: "", source: "clerk", blank: false, optional: false, clerk };
  const optional = entry.blank === "none";
  return { ...base, kind: "text", value: "", source: "empty", blank: !optional, optional };
}

/** The clerk-blank text each clerk field shows until filing, matching the CLERK_BLANKS rules. */
export const CLERK_TEXT: Record<"cause" | "court", string> = { cause: CLERK_BLANKS[0]!, court: CLERK_BLANKS[1]! };
