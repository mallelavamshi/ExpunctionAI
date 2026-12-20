/**
 * Turns the reader's facts (one list per document) into arrests and charges.
 * Court papers are tied together by cause number. Booking sheets, DPS histories and
 * decline letters carry no cause number, so they join a charge by offense name and arrest date.
 */
import type { DocType, Segment } from "@expunction/reader";
import { isDay, type Day } from "./dates.ts";
import { offenseSimilarity } from "./offense.ts";
import type { CaseFact, Track } from "./types.ts";

const COURT = new Set<DocType>([
  "charging_instrument",
  "dismissal_order",
  "acquittal_judgment",
  "judgment_of_conviction",
  "deferred_adjudication_order",
  "discharge_order",
  "docket_sheet",
]);
const ARREST = new Set<DocType>(["booking_sheet", "dps_criminal_history", "charge_declined"]);
const PERSON = new Set(["person_name", "date_of_birth"]);
const ARREST_FIELDS = new Set(["arrest_date", "arresting_agency", "booking_number"]);
/**
 * Fields that tie a paper to an arrest or a charge. A paper with none of them (a jail screening form
 * gives a name, sex, birth date and county) says who the person is, and belongs to no arrest.
 */
const ANCHORS = new Set([
  ...ARREST_FIELDS,
  "cause_number",
  "offense",
  "statute",
  "offense_level",
  "offense_date",
  "filing_date",
  "plea",
  "plea_date",
  "supervision_period",
  "disposition",
  "disposition_date",
  "dismissal_reason",
  "sentence",
]);
/** Printed once at the top of a list; later entries in the list inherit them. */
const SHARED = [...ARREST_FIELDS, "county", "court"];
/** Fields where two trusted documents disagreeing matters. */
const COMPARE = new Set(["arrest_date", "offense_date", "filing_date", "offense_level", "date_of_birth"]);

/** Which document to believe first: court papers on the charge, the booking record on the arrest. */
const COURT_RANK: Partial<Record<DocType, number>> = {
  judgment_of_conviction: 9,
  acquittal_judgment: 9,
  deferred_adjudication_order: 9,
  discharge_order: 9,
  dismissal_order: 9,
  charging_instrument: 8,
  charge_declined: 7,
  docket_sheet: 6,
  dps_criminal_history: 5,
  booking_sheet: 4,
};
const ARREST_RANK: Partial<Record<DocType, number>> = {
  booking_sheet: 9,
  charge_declined: 8,
  dps_criminal_history: 7,
  charging_instrument: 6,
  docket_sheet: 5,
};

/** The value to use for a field, the facts behind it, and other values trusted documents give. */
export type Picked = { value: string; trusted: boolean; facts: CaseFact[]; others: string[] };

const norm = (s: string) => s.toLowerCase().replace(/\s+/g, " ").trim();

/** Trusted facts beat scans; then the more authoritative document wins. */
/**
 * Where a charge's filing date comes from: the charging paper itself, or a record listing it.
 * A FILED stamp on a motion, order or judgment dates that paper, not the charge; taking it would
 * shorten the time the charge was pending and bring a limitations date too early.
 */
const CHARGE_FILED_RANK: Partial<Record<DocType, number>> = {
  charging_instrument: 9,
  docket_sheet: 8,
  dps_criminal_history: 7,
};

/** Where a field may come from, when only some papers can give it. */
const SOURCES: Partial<Record<string, (docType: DocType) => boolean>> = {
  filing_date: (t) => t in CHARGE_FILED_RANK,
  // A booking sheet's case number is the police agency's (OCA), not the court's.
  cause_number: (t) => t !== "booking_sheet",
};

export function pick(facts: readonly CaseFact[], field: string): Picked | undefined {
  const from = SOURCES[field];
  const candidates = facts.filter((f) => f.field === field && f.value.trim() && (!from || from(f.docType)));
  if (!candidates.length) return undefined;
  const rank = field === "filing_date" ? CHARGE_FILED_RANK : ARREST_FIELDS.has(field) ? ARREST_RANK : COURT_RANK;
  const sorted = [...candidates].sort(
    (a, b) => Number(b.trusted) - Number(a.trusted) || (rank[b.docType] ?? 0) - (rank[a.docType] ?? 0),
  );
  const top = sorted[0]!;
  const backing = sorted.filter((f) => f.trusted === top.trusted && norm(f.value) === norm(top.value));
  const others =
    top.trusted && COMPARE.has(field)
      ? [...new Set(sorted.filter((f) => f.trusted && norm(f.value) !== norm(top.value)).map((f) => f.value))]
      : [];
  return { value: top.value, trusted: top.trusted, facts: backing, others };
}

export type TrackInfo = {
  kind: Track;
  /** Dismissal, acquittal, judgment, decline or discharge date. */
  on: Day | null;
  /** Deferred adjudication only: the day supervision began. */
  placedOn: Day | null;
  /** The disposition facts behind this. */
  facts: CaseFact[];
  /**
   * Deferred adjudication only: a discharge (or dismissal) read only from a page image. It still
   * ends the supervision, but only the rules that count from that day cite it, so an answer that
   * doesn't rest on it (deferred adjudication rules out expunction) doesn't wait on confirming it.
   */
  unconfirmedEnd: CaseFact[];
};

export type ChargeRec = { id: string; arrestId: string; facts: CaseFact[]; files: string[]; track: TrackInfo };
export type ArrestRec = { id: string; date: Picked | undefined; agency: Picked | undefined; charges: ChargeRec[] };
export type Joined = { name: Picked | undefined; dob: Picked | undefined; arrests: ArrestRec[] };

/**
 * One document's facts about one arrest or charge (the reader's "group"). `doc` is the first page
 * of the document inside its file, so two orders of one type in one PDF stay two documents.
 */
type Rec = { file: string; docType: DocType; doc: number; group: number; facts: CaseFact[] };
type Cluster = { recs: Rec[] };

export function join(facts: readonly CaseFact[], segments: readonly Segment[] = []): Joined {
  const person = facts.filter((f) => PERSON.has(f.field));
  const relevant = facts.filter((f) => !PERSON.has(f.field) && (COURT.has(f.docType) || ARREST.has(f.docType)));
  const arrests = groupArrests(cluster(records(relevant, segments)));
  return { name: pick(person, "person_name"), dob: pick(person, "date_of_birth"), arrests };
}

/** The document a fact came from: the first page of its segment, or 0 when segments aren't known. */
function docOf(f: CaseFact, segments: readonly Segment[]): number {
  return segments.find((s) => s.file === f.file && s.docType === f.docType && s.pages.includes(f.page))?.pages[0] ?? 0;
}

function records(facts: readonly CaseFact[], segments: readonly Segment[]): Rec[] {
  const byKey = new Map<string, Rec>();
  for (const f of facts) {
    const doc = docOf(f, segments);
    const key = `${f.file}\u0000${f.docType}\u0000${doc}\u0000${f.group}`;
    let rec = byKey.get(key);
    if (!rec) byKey.set(key, (rec = { file: f.file, docType: f.docType, doc, group: f.group, facts: [] }));
    rec.facts.push(f);
  }
  const list = [...byKey.values()]
    .filter((rec) => rec.facts.some((f) => ANCHORS.has(f.field)))
    .sort((a, b) => a.file.localeCompare(b.file) || a.doc - b.doc || a.group - b.group);
  for (const rec of list) {
    if (rec.group === 1) continue;
    const earlier = list.filter((e) => e.file === rec.file && e.docType === rec.docType && e.doc === rec.doc && e.group < rec.group).reverse();
    for (const field of SHARED) {
      if (rec.facts.some((f) => f.field === field)) continue;
      const inherited = earlier.map((e) => e.facts.find((f) => f.field === field)).find((f) => f !== undefined);
      if (inherited) rec.facts.push(inherited);
    }
  }
  return list;
}

function cluster(recs: Rec[]): Cluster[] {
  const clusters: Cluster[] = [];
  const byCause = new Map<string, Cluster>();
  const loose: Rec[] = [];
  for (const rec of recs) {
    const cause = COURT.has(rec.docType) ? pick(rec.facts, "cause_number")?.value : undefined;
    if (!cause) {
      loose.push(rec);
      continue;
    }
    const key = cause.toUpperCase().replace(/[^A-Z0-9]/g, "");
    let c = byCause.get(key);
    if (!c) {
      byCause.set(key, (c = { recs: [] }));
      clusters.push(c);
    }
    c.recs.push(rec);
  }

  const order = (r: Rec) => (COURT.has(r.docType) ? 0 : r.docType === "charge_declined" ? 1 : r.docType === "booking_sheet" ? 2 : 3);
  for (const rec of loose.sort((a, b) => order(a) - order(b))) {
    const offense = pick(rec.facts, "offense")?.value;
    const arrested = pick(rec.facts, "arrest_date")?.value;
    let best: Cluster | undefined;
    let bestScore = 0;
    for (const c of clusters) {
      // Two lines of one document are two charges.
      if (c.recs.some((x) => x.file === rec.file && x.docType === rec.docType && x.doc === rec.doc)) continue;
      const cf = c.recs.flatMap((x) => x.facts);
      const arrestDates = new Set(cf.filter((f) => f.field === "arrest_date").map((f) => f.value));
      if (arrested && arrestDates.size && !arrestDates.has(arrested)) continue;
      const offenseDates = cf.filter((f) => f.field === "offense_date").map((f) => f.value);
      if (arrested && offenseDates.length && offenseDates.every((d) => d > arrested)) continue; // arrest can't come before the offense
      const names = cf.filter((f) => f.field === "offense").map((f) => f.value);
      let score = offense
        ? Math.max(0, ...names.map((n) => offenseSimilarity(offense, n)))
        : arrested && arrestDates.has(arrested)
          ? 0.5
          : 0;
      if (arrested && offenseDates.includes(arrested)) score += 0.1;
      if (score >= 0.5 && score > bestScore) {
        best = c;
        bestScore = score;
      }
    }
    if (best) best.recs.push(rec);
    else clusters.push({ recs: [rec] });
  }
  return clusters;
}

type Event = { disposition: string; fact: CaseFact; date: CaseFact | undefined };

function trackOf(recs: Rec[]): TrackInfo {
  const all: Event[] = recs.flatMap((r) =>
    r.facts
      .filter((f) => f.field === "disposition")
      .map((fact) => ({
        disposition: fact.value,
        fact,
        date: r.facts
          .filter((g) => g.field === "disposition_date" && isDay(g.value))
          .sort((a, b) => Number(b.trusted) - Number(a.trusted))[0],
      })),
  );
  const trusted = all.filter((e) => e.fact.trusted);
  const events = trusted.length ? trusted : all;
  const findIn = (list: Event[], d: string) =>
    list.filter((e) => e.disposition === d).sort((a, b) => (COURT_RANK[b.fact.docType] ?? 0) - (COURT_RANK[a.fact.docType] ?? 0))[0];
  const find = (d: string) => findIn(events, d);
  const used: Event[] = [];
  const take = (e: Event | undefined) => {
    if (e) used.push(e);
    return e?.date?.value ?? null;
  };

  let kind: Track = "unknown";
  let on: Day | null = null;
  let placedOn: Day | null = null;
  let unconfirmedEnd: CaseFact[] = [];
  const convicted = find("convicted");
  const deferred = find("deferred_adjudication");
  const discharged = find("discharged");
  if (convicted) {
    kind = "convicted";
    on = take(convicted);
  } else if (deferred || discharged) {
    kind = "deferred";
    placedOn = take(deferred);
    const trustedEnd = discharged ?? (deferred ? find("dismissed") : undefined);
    if (trustedEnd) on = take(trustedEnd);
    else {
      // A discharge read only from a page image still ends the supervision; leaving it out would
      // report the order as missing. See TrackInfo.unconfirmedEnd.
      const end = findIn(all, "discharged") ?? (deferred ? findIn(all, "dismissed") : undefined);
      on = end?.date?.value ?? null;
      if (end) unconfirmedEnd = end.date ? [end.fact, end.date] : [end.fact];
    }
  } else {
    for (const k of ["acquitted", "dismissed", "no_billed", "not_filed", "pending"] as const) {
      const e = find(k);
      if (e) {
        kind = k;
        on = take(e);
        break;
      }
    }
  }
  return { kind, on, placedOn, facts: used.flatMap((e) => (e.date ? [e.fact, e.date] : [e.fact])), unconfirmedEnd };
}

function groupArrests(clusters: Cluster[]): ArrestRec[] {
  const items = clusters.map((c, i) => {
    const facts = [...new Map(c.recs.flatMap((r) => r.facts).map((f) => [f.key, f])).values()];
    return { c, i, facts, arrested: pick(facts, "arrest_date")?.value };
  });
  const known = [...new Set(items.flatMap((x) => (x.arrested ? [x.arrested] : [])))];
  const groups = new Map<string, typeof items>();
  for (const x of items) {
    let key = x.arrested;
    if (!key) {
      // A court paper without an arrest date belongs to the only arrest, or the one on its offense date.
      const offenseDate = pick(x.facts, "offense_date")?.value;
      key = known.length === 1 ? known[0] : offenseDate && known.includes(offenseDate) ? offenseDate : `?${x.i}`;
    }
    const list = groups.get(key!) ?? [];
    list.push(x);
    groups.set(key!, list);
  }
  const keys = [...groups.keys()].sort((a, b) => Number(a.startsWith("?")) - Number(b.startsWith("?")) || a.localeCompare(b));
  let n = 0;
  return keys.map((key, k) => {
    const id = `A${k + 1}`;
    const members = groups.get(key)!.sort((a, b) => {
      const ca = pick(a.facts, "cause_number")?.value ?? "￿";
      const cb = pick(b.facts, "cause_number")?.value ?? "￿";
      return ca.localeCompare(cb) || a.i - b.i;
    });
    const all = members.flatMap((m) => m.facts);
    const charges = members.map((m) => ({
      id: `C${++n}`,
      arrestId: id,
      facts: m.facts,
      files: [...new Set(m.facts.map((f) => f.file))],
      track: trackOf(m.c.recs),
    }));
    return { id, date: pick(all, "arrest_date"), agency: pick(all, "arresting_agency"), charges };
  });
}
