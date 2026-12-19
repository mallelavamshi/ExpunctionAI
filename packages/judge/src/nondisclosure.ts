/** Orders of nondisclosure, Government Code Chapter 411, Subchapter E-1. Only after deferred adjudication or a conviction. */
import { addDays, addPeriod, addYears, laterOf } from "./dates.ts";
import { sentenceCase } from "./expunction.ts";
import { pick, type Picked } from "./join.ts";
import {
  excludedFromConvictionRoute,
  inListedChapter,
  isBarred,
  isBwi,
  isDwi,
  isFelony,
  levelLabel,
  parseStatute,
  statuteLabel,
  type Statute,
} from "./offense.ts";
import { Draft, RULES, type Ctx } from "./rules.ts";
import type { Finding } from "./types.ts";

const PRIOR = "No other conviction or deferred adjudication, before or since, except fine-only traffic tickets (§ 411.074).";
const FAMILY = "No family-violence finding in the judgment (§ 411.074).";
/** § 411.072 covers discharges on or after this day. */
const AUTO_FROM = "2017-09-01";

/** Null when the charge didn't end in deferred adjudication or a conviction: those go to expunction. */
export function nondisclosure(x: Ctx): Finding | null {
  const t = x.charge.track;
  if (t.kind !== "deferred" && t.kind !== "convicted") return null;
  const statuteP = pick(x.charge.facts, "statute");
  const st = parseStatute(statuteP?.value);
  const offense = pick(x.charge.facts, "offense")?.value ?? "";
  if (st && isBarred(st)) {
    const d = new Draft("nondisclosure", RULES.nd_barred);
    d.cite(t.facts);
    d.maybe(statuteP, "statute");
    d.notEligible(`${statuteLabel(st)} is on the list of offenses that bar every order of nondisclosure (§ 411.074(b)).`);
    return d.finish(x.asOf);
  }
  return t.kind === "deferred" ? afterDeferred(x, st, statuteP, offense) : afterConviction(x, st, statuteP, offense);
}

function afterDeferred(x: Ctx, st: Statute | null, statuteP: Picked | undefined, offense: string): Finding {
  const { charge: c, asOf } = x;
  const t = c.track;
  const dwi = isDwi(st, offense);
  const bwi = isBwi(st, offense);
  const d = new Draft("nondisclosure", dwi || bwi ? RULES.nd_deferred_dwi : RULES.nd_deferred);
  d.cite(t.facts);
  d.maybe(statuteP, "statute");

  if (!t.on) {
    d.missing.push("discharge and dismissal order");
    const period = d.maybe(pick(c.facts, "supervision_period"), "supervision period");
    const ends = t.placedOn && period ? addPeriod(t.placedOn, period) : null;
    if (ends) {
      d.opensOn(ends);
      d.why.push(`Placed on deferred adjudication on ${t.placedOn} for ${period}, so supervision should end about ${ends}. Nondisclosure starts after the discharge and dismissal.`);
    } else d.why.push("Nondisclosure starts after the discharge and dismissal, and no discharge order is in the file.");
    return d.finish(asOf);
  }
  d.cite(t.unconfirmedEnd);
  const discharged = t.on;

  if (dwi || bwi) {
    const on = addYears(discharged, 2);
    d.opensOn(on);
    d.why.push(`Deferred adjudication for ${dwi ? "DWI" : "BWI"}, discharged ${discharged}. The wait is 2 years from the discharge (§ 411.0726), so a petition is allowed from ${on}.`);
    d.confirm.push(
      "Alcohol concentration was under 0.15, and the person held no commercial driver's license or permit.",
      "No crash involving another person, including a passenger.",
      "Punishment wasn't enhanced under Penal Code § 49.09.",
      PRIOR,
    );
    return d.finish(asOf);
  }

  const level = d.need(pick(c.facts, "offense_level"), "offense level");
  if (!level) return d.finish(asOf);
  const named = st ? statuteLabel(st) : "the offense";
  if (isFelony(level)) {
    const on = addYears(discharged, 5);
    d.opensOn(on);
    d.why.push(`Felony deferred adjudication, discharged ${discharged}. A petition is allowed 5 years after the discharge (§ 411.0725): ${on}.`);
  } else if (st && inListedChapter(st)) {
    const on = addYears(discharged, 2);
    d.opensOn(on);
    d.why.push(`${sentenceCase(named)} is in Penal Code chapter ${st.chapter}, so the wait is 2 years from the discharge on ${discharged} (§ 411.0725): ${on}.`);
  } else if (st && discharged >= AUTO_FROM && !(st.code === "PC" && st.chapter === "71")) {
    d.rule = RULES.nd_auto;
    const on = t.placedOn ? laterOf(discharged, addDays(t.placedOn, 180)) : discharged;
    d.opensOn(on);
    d.why.push(
      `Nonviolent misdemeanor (${named}) on deferred adjudication${t.placedOn ? ` from ${t.placedOn}` : ""}, discharged ${discharged}. After the discharge the court must issue the order itself, once 180 days on supervision have passed (§ 411.072).`,
    );
    d.why.push("If no order was issued, the client can ask the court for one by letter, with a $28 fee.");
    d.confirm.push("Whether the court already issued the order.", "The court made no finding that an order is against the best interest of justice.");
    if (!t.placedOn) d.confirm.push("At least 180 days on deferred adjudication.");
  } else {
    d.opensOn(discharged);
    d.why.push(`Misdemeanor deferred adjudication, discharged ${discharged}: a petition is allowed right away (§ 411.0725).`);
    if (discharged < AUTO_FROM) d.why.push("Discharged before Sept. 1, 2017, so the automatic order (§ 411.072) doesn't apply.");
    if (!st) d.confirm.push("The offense isn't under Penal Code ch. 20, 21, 22, 25, 42, 43 or 46, which wait 2 years; no statute was found in the documents.");
  }
  d.confirm.push(PRIOR, FAMILY);
  return d.finish(asOf);
}

function afterConviction(x: Ctx, st: Statute | null, statuteP: Picked | undefined, offense: string): Finding {
  const { charge: c, asOf } = x;
  const t = c.track;
  const dwi = isDwi(st, offense);
  const d = new Draft("nondisclosure", dwi ? RULES.nd_conviction_dwi : RULES.nd_conviction);
  d.cite(t.facts);
  d.maybe(statuteP, "statute");
  const level = d.need(pick(c.facts, "offense_level"), "offense level");
  const sentence = d.maybe(pick(c.facts, "sentence"), "sentence") ?? "";
  const probation = /community supervision|probat/i.test(sentence);
  if (!level) return d.finish(asOf);

  if (isFelony(level)) {
    d.rule = RULES.nd_none;
    d.notEligible("Texas allows no order of nondisclosure for a felony conviction; felonies qualify only after deferred adjudication.");
    return d.finish(asOf);
  }
  const convicted = t.on;
  if (!convicted) d.missing.push("judgment date");

  if (dwi) {
    if (level !== "class_b") {
      d.notEligible(`The DWI routes need a Class B DWI; this is a ${levelLabel(level)}.`);
      return d.finish(asOf);
    }
    if (probation) {
      d.rule = RULES.nd_probation_dwi;
      d.why.push(`Class B DWI conviction with community supervision (${sentence}).`);
      d.review.push(
        "Needs the date supervision was completed: a petition is allowed 2 years after it if an ignition interlock was required for 6 months or more, otherwise 5 years (§ 411.0731).",
      );
    } else if (convicted) {
      const on = addYears(convicted, 5);
      d.opensOn(on);
      d.why.push(`Class B DWI conviction without community supervision${sentence ? ` (sentence: ${sentence})` : ""}.`);
      d.why.push(
        `The wait is 5 years after the sentence is completed, or 3 years if an ignition interlock was required for 6 months or more (§ 411.0736). Counted here from the judgment on ${convicted}: ${on}.`,
      );
      d.confirm.push("The date the sentence was completed: jail served, fine and costs paid.");
    }
    d.confirm.push("Alcohol concentration was under 0.15.", "No crash involving another person, including a passenger.", PRIOR);
    return d.finish(asOf);
  }

  if (isBwi(st, offense) || excludedFromConvictionRoute(st)) {
    d.notEligible(`${st ? statuteLabel(st) : "This offense"} is left out of the misdemeanor-conviction route (§ 411.0735).`);
    return d.finish(asOf);
  }
  if (probation) {
    d.rule = RULES.nd_probation;
    d.why.push(`Misdemeanor conviction with community supervision (${sentence}).`);
    d.review.push(
      "Needs the date supervision was completed: a petition is allowed right after it, or 2 years after it for Penal Code ch. 20, 21, 22, 25, 42, 43 or 46 (§ 411.073).",
    );
  } else if (convicted) {
    const fineOnly = level === "class_c";
    const on = fineOnly ? convicted : addYears(convicted, 2);
    d.opensOn(on);
    d.why.push(
      fineOnly
        ? `Fine-only misdemeanor conviction: a petition is allowed once the sentence is completed (§ 411.0735). Counted from the judgment on ${convicted}.`
        : `${sentenceCase(levelLabel(level))} conviction: the wait is 2 years after the sentence is completed (§ 411.0735). Counted here from the judgment on ${convicted}: ${on}.`,
    );
    d.confirm.push(
      "The date the sentence was completed, including any jail, fines, costs and restitution.",
      "The court finds the offense wasn't violent or sexual (assault under Penal Code § 22.01 can still qualify).",
    );
  }
  d.confirm.push(PRIOR);
  return d.finish(asOf);
}
