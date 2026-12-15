/** Expunction, Code of Criminal Procedure Chapter 55A. Every function returns one finding for one charge. */
import { addDays, addYears, daysBetween } from "./dates.ts";
import { pick, type ChargeRec, type Picked } from "./join.ts";
import { isFelony, levelLabel } from "./offense.ts";
import { Draft, RULES, type Ctx } from "./rules.ts";
import type { Finding, Track } from "./types.ts";

const CLEARED = new Set<Track>(["dismissed", "acquitted", "not_filed", "no_billed"]);
const HOW: Record<Track, string> = {
  convicted: "ended in a conviction",
  deferred: "ended in deferred adjudication",
  pending: "is still pending",
  unknown: "has no record of how it ended",
  dismissed: "was dismissed",
  acquitted: "ended in an acquittal",
  not_filed: "was never filed",
  no_billed: "was no-billed",
};
const RPGP = "Ex parte R.P.G.P., No. 19-1051 (Tex. 2021)";

/** Reasons that open art. 55A.053(a)(2) right away. */
const GROUNDS: { re: RegExp; text: string; once?: boolean }[] = [
  { re: /veteran/i, text: "the person completed a veterans treatment court program", once: true },
  { re: /mental health court/i, text: "the person completed a mental health court program", once: true },
  { re: /pre-?trial (intervention|diversion)/i, text: "the person completed a pretrial intervention program" },
  {
    re: /mistake|false information|(no|lack of|absence of|without) probable cause/i,
    text: "the charge rested on mistake, false information or a similar reason showing no probable cause",
  },
  { re: /\bvoid\b/i, text: "the charging instrument was void" },
];

export const sentenceCase = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);
const clip = (s: string, n = 70) => (s.length > n ? `${s.slice(0, n - 1).trimEnd()}…` : s);
const offenseOf = (c: ChargeRec) => pick(c.facts, "offense")?.value ?? "Another charge";
const levelOf = (c: ChargeRec) => pick(c.facts, "offense_level")?.value;
const arrestDate = (x: Ctx) => pick(x.charge.facts, "arrest_date") ?? x.arrest.date;

export function expunction(x: Ctx): Finding {
  switch (x.charge.track.kind) {
    case "acquitted":
      return acquitted(x);
    case "convicted":
      return convicted(x);
    case "deferred":
      return deferred(x);
    case "not_filed":
    case "no_billed":
      return noCharge(x);
    case "dismissed":
      return dismissed(x);
    case "pending":
      return pending(x);
    default:
      return unknown(x);
  }
}

/**
 * Other charges from the same arrest that didn't end clean. Ex parte R.P.G.P. judges a
 * misdemeanor by itself under former art. 55.01(a)(2)(A), now arts. 55A.052-.053; a felony
 * from the same transaction brings the whole arrest in.
 */
function sameArrest(x: Ctx, d: Draft, level: string | undefined, route: "charge" | "limitations"): void {
  const felony = isFelony(level) || x.others.some((o) => isFelony(levelOf(o)));
  for (const o of x.others.filter((o) => !CLEARED.has(o.track.kind))) {
    const head = `${offenseOf(o)}, from the same arrest, ${HOW[o.track.kind]}.`;
    if (felony) d.review.push(`${head} With a felony in the arrest, the charges are judged together (${RPGP}).`);
    else if (route === "charge") d.why.push(`${head} That doesn't block this one: a misdemeanor is judged on its own (${RPGP}).`);
    else
      d.review.push(
        `${head} ${RPGP} judges misdemeanors one at a time under former art. 55.01(a)(2)(A), now arts. 55A.052–.053. Whether that reaches the limitations route (art. 55A.054) is your call.`,
      );
  }
}

function acquitted(x: Ctx): Finding {
  const t = x.charge.track;
  const d = new Draft("expunction", RULES.exp_acquitted);
  d.cite(t.facts);
  d.why.push("Acquitted at trial: expunction is a right, with no waiting period (art. 55A.002).");
  if (t.on) d.opensOn(t.on);
  else d.missing.push("acquittal date");
  for (const o of x.others.filter((o) => !CLEARED.has(o.track.kind)))
    d.review.push(
      `${offenseOf(o)}, from the same arrest, ${HOW[o.track.kind]}. Art. 55A.151 bars expunction if both came from the same criminal episode; unrelated charges can still be expunged one at a time (State v. T.S.N., 547 S.W.3d 617 (Tex. 2018)).`,
    );
  return d.finish(x.asOf);
}

function convicted(x: Ctx): Finding {
  const t = x.charge.track;
  const d = new Draft("expunction", RULES.exp_released);
  d.cite(t.facts);
  d.notEligible(
    `The charge ended in a conviction${t.on ? ` on ${t.on}` : ""}. Art. 55A.051 needs a charge that didn't end in a final conviction; only a pardon would open expunction (arts. 55A.003–.004).`,
  );
  return d.finish(x.asOf);
}

function deferred(x: Ctx): Finding {
  const t = x.charge.track;
  const d = new Draft("expunction", RULES.exp_released);
  d.cite(t.facts);
  const level = d.need(pick(x.charge.facts, "offense_level"), "offense level");
  if (level === "class_c") {
    if (t.on) d.opensOn(t.on);
    d.why.push("Class C misdemeanor: art. 55A.051 bars expunction after community supervision except for Class C, so it opens once the case is dismissed.");
    d.review.push("Confirm this was a Class C deferred disposition that ended in a dismissal.");
  } else {
    d.notEligible(
      "Deferred adjudication is community supervision under Chapter 42A, which art. 55A.051 rules out above a Class C misdemeanor. Nondisclosure is the route.",
    );
  }
  return d.finish(x.asOf);
}

function noCharge(x: Ctx): Finding {
  const { charge: c, asOf } = x;
  const t = c.track;
  const d = new Draft("expunction", RULES.exp_no_charge);
  d.cite(t.facts);
  d.why.push(
    t.kind === "not_filed"
      ? `No charge was filed after the arrest${t.on ? `; the prosecutor declined on ${t.on}` : ""}.`
      : `A grand jury no-billed the charge${t.on ? ` on ${t.on}` : ""}, so no indictment was presented.`,
  );
  const arrested = d.need(arrestDate(x), "arrest date");
  const level = d.need(pick(c.facts, "offense_level"), "offense level");
  const felonyAlongside = x.others.some((o) => isFelony(levelOf(o)));
  if (arrested && level) {
    const [sub, wait, on] =
      isFelony(level) || felonyAlongside
        ? ["(a)(3)", "three years", addYears(arrested, 3)]
        : level === "class_c"
          ? ["(a)(1)", "180 days", addDays(arrested, 180)]
          : ["(a)(2)", "one year", addYears(arrested, 1)];
    d.rule = { ...RULES.exp_no_charge, cite: `Tex. Code Crim. Proc. art. 55A.052${sub}` };
    d.opensOn(on);
    d.why.push(
      `${sentenceCase(levelLabel(level))}${felonyAlongside && !isFelony(level) ? " arrested along with a felony" : ""}: the wait is ${wait} from the arrest on ${arrested}, so expunction opens on ${on}.`,
    );
    d.why.push("If the prosecutor certifies the records are no longer needed, there is no wait (art. 55A.052(a)(4)).");
  }
  d.confirm.push("No charge has been filed for this arrest since.");
  sameArrest(x, d, level, "charge");
  return d.finish(asOf);
}

function dismissed(x: Ctx): Finding {
  const t = x.charge.track;
  const reasonP = pick(x.charge.facts, "dismissal_reason");
  const ground = reasonP && GROUNDS.find((g) => g.re.test(reasonP.value));
  if (!ground) return limitations(x, reasonP);

  const d = new Draft("expunction", RULES.exp_dismissed);
  d.cite(t.facts);
  d.maybe(reasonP, "dismissal reason");
  if (t.on) d.opensOn(t.on);
  else d.missing.push("dismissal date");
  d.why.push(`Dismissed because ${ground.text}: art. 55A.053(a)(2) gives expunction with no wait once the court finds that reason.`);
  d.confirm.push(`The court finds the charge was dismissed because ${ground.text}.`);
  if (ground.once) d.confirm.push("An affidavit that the person hasn't had an expunction on this ground before (art. 55A.053(b)–(c)).");
  sameArrest(x, d, levelOf(x.charge), "charge");
  return d.finish(x.asOf);
}

/** Dismissed for an unlisted reason: wait until a new prosecution is barred (art. 55A.054). */
function limitations(x: Ctx, reasonP: Picked | undefined): Finding {
  const { charge: c, asOf } = x;
  const t = c.track;
  const d = new Draft("expunction", RULES.exp_limitations);
  d.cite(t.facts);
  const reason = d.maybe(reasonP, "dismissal reason");
  d.why.push(
    reason
      ? `Dismissed ("${clip(reason)}"). That isn't one of the reasons art. 55A.053 lists, so expunction waits until limitations bars a new prosecution (art. 55A.054).`
      : "Dismissed, with no reason in the documents, so expunction waits until limitations bars a new prosecution (art. 55A.054).",
  );
  const level = d.need(pick(c.facts, "offense_level"), "offense level");
  const offenseDate = pick(c.facts, "offense_date");
  const start = offenseDate ? d.need(offenseDate, "offense date") : d.need(arrestDate(x), "offense date or arrest date");
  if (!offenseDate && start)
    d.why.push(`No offense date in the documents, so the count starts at the arrest on ${start}. An offense can't come after its arrest, so this never comes out early.`);
  const filed = d.maybe(pick(c.facts, "filing_date"), "filing date");
  if (!t.on) d.missing.push("dismissal date");

  if (level && start && t.on) {
    const paused = Math.max(0, daysBetween(filed ?? start, t.on));
    const years = isFelony(level) ? 3 : 2;
    const barred = addDays(addYears(start, years), paused + 1);
    d.opensOn(barred);
    const pause = filed
      ? `The ${paused} days the charge was pending (filed ${filed}, dismissed ${t.on}) don't count (art. 12.05(b))`
      : `No filing date was found, so all ${paused} days up to the dismissal on ${t.on} are left out, as if the charge was pending the whole time (art. 12.05(b))`;
    if (isFelony(level)) {
      d.why.push(`${pause}.`);
      d.review.push(
        `Felony limitations depend on the offense (art. 12.01): 3 years for most, longer or none for many. ${barred} is the earliest possible date, using 3 years.`,
      );
    } else {
      d.why.push(`Misdemeanor limitations are 2 years, counted from ${start} (art. 12.02(a)). ${pause}. A new prosecution is barred from ${barred}.`);
    }
  }
  d.confirm.push("Time spent outside Texas since the offense doesn't count toward limitations (art. 12.05(a)); check for long absences.");
  sameArrest(x, d, level, "limitations");
  return d.finish(asOf);
}

function pending(x: Ctx): Finding {
  const d = new Draft("expunction", RULES.exp_released);
  d.cite(x.charge.track.facts);
  d.notEligible("The charge is still pending; art. 55A.051 needs it to be over first.");
  return d.finish(x.asOf);
}

function unknown(x: Ctx): Finding {
  const d = new Draft("expunction", RULES.exp_released);
  d.missing.push("how the charge ended (dismissal order, judgment or decline letter)");
  return d.finish(x.asOf);
}
