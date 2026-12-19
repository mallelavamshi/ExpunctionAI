import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";
import { keyFacts, type CaseJudgment } from "@expunction/judge";
import type { CaseResult } from "@expunction/reader/core";
import { confirmationsFor, judgmentsForStory, validateStory, type Story } from "../../../scripts/story-check.ts";

const ROOT = resolve(import.meta.dirname, "../../..");

const judgment = (status: "eligible" | "waiting" | "not_eligible", eligibleOn: string | null): CaseJudgment =>
  ({ caseId: "a", asOf: "2026-12-17", person: { name: "A B", dateOfBirth: "1990-01-01" }, arrests: [], best: { chargeId: "c1", remedy: "expunction", status, eligibleOn, label: "" }, nextCheckAt: null, ignored: 0 }) as unknown as CaseJudgment;

const steps = (...list: [string, string, Record<string, string>?][]) => list.map(([at, d, data]) => ({ at, do: d, ...(data ? { data } : {}) })) as Story[number]["steps"];
const upToPetition = (day: string) =>
  steps([`${day}T09:00:00-06:00`, "draft"], [`${day}T09:05:00-06:00`, "send"], [`${day}T18:00:00-06:00`, "open"], [`${day}T18:05:00-06:00`, "verify"], [`${day}T18:10:00-06:00`, "yes"], [`${day}T18:20:00-06:00`, "pay"], [`${day}T19:00:00-06:00`, "petition"]);

describe("validateStory", () => {
  it("flags a petition dated before the client is eligible", () => {
    const problems = validateStory([{ clientId: "a", steps: upToPetition("2026-03-02") }], { a: judgment("eligible", "2026-06-30") });
    expect(problems.join("\n")).toMatch(/a: petition on 2026-03-02, before eligible on 2026-06-30/);
  });

  it("flags a first email sent before the client qualifies: they are scheduled, not emailed", () => {
    const problems = validateStory([{ clientId: "a", steps: steps(["2026-12-13T09:00:00-06:00", "draft"], ["2026-12-13T09:05:00-06:00", "send"]) }], { a: judgment("waiting", "2026-12-22") });
    expect(problems).toEqual(["a: draft on 2026-12-13, before they qualify on 2026-12-22", "a: send on 2026-12-13, before they qualify on 2026-12-22"]);
  });

  it("flags contact with a client who has nothing to offer, and an unknown client", () => {
    const problems = validateStory(
      [{ clientId: "a", steps: steps(["2026-03-02T09:00:00-06:00", "draft"]) }, { clientId: "zz", steps: [] }],
      { a: judgment("not_eligible", null) },
    );
    expect(problems.join("\n")).toMatch(/a: draft .* not eligible or waiting/);
    expect(problems.join("\n")).toMatch(/zz: no such client/);
  });

  it("flags dates out of order and a skipped stage", () => {
    const outOfOrder = steps(["2026-03-03T09:00:00-06:00", "draft"], ["2026-03-02T09:00:00-06:00", "send"]);
    const skipped = steps(["2026-03-02T09:00:00-06:00", "draft"], ["2026-03-03T09:00:00-06:00", "verify"]);
    const problems = validateStory([{ clientId: "a", steps: outOfOrder }, { clientId: "b", steps: skipped }], { a: judgment("eligible", "2020-01-01"), b: judgment("eligible", "2020-01-01") });
    expect(problems.join("\n")).toMatch(/a: send .* before the step before it/);
    expect(problems.join("\n")).toMatch(/b: verify comes before send/);
  });

  it("needs a cause number to file, a hearing date after the step, and the ruling on the hearing day", () => {
    const base = upToPetition("2026-03-02");
    const rest = steps(["2026-03-05T09:00:00-06:00", "ready"], ["2026-03-06T09:00:00-06:00", "filed"], ["2026-03-09T09:00:00-06:00", "hearing", { date: "2026-03-01" }], ["2026-04-20T09:00:00-05:00", "granted"]);
    const problems = validateStory([{ clientId: "a", steps: [...base, ...rest] }], { a: judgment("eligible", "2020-01-01") });
    const text = problems.join("\n");
    expect(text).toMatch(/a: filed needs data.causeNumber/);
    expect(text).toMatch(/a: hearing date 2026-03-01 is not after/);
    expect(text).toMatch(/a: granted on 2026-04-20, not on the hearing day 2026-03-01/);
  });

  it("accepts the committed seed/story.json against the sample firm's own reads", async () => {
    const story = JSON.parse(readFileSync(resolve(ROOT, "seed/story.json"), "utf8")) as Story;
    expect(validateStory(story, await judgmentsForStory(resolve(ROOT, "seed"), resolve(ROOT, "fixtures"), "2026-12-17"))).toEqual([]);
  });
});

describe("confirmationsFor, a careful lawyer checking scanned facts against the page", () => {
  const fact = (field: string, value: string, verification: string, group = 1) =>
    ({ file: "scan.pdf", docType: "dismissal_order", field, value, quote: `${field} ${value}`, page: 1, group, verification, model: "m" }) as CaseResult["facts"][number];
  const result = (facts: CaseResult["facts"]) => ({ caseId: "x", facts }) as unknown as CaseResult;
  const truth = { facts: [
    { file: "scan.pdf", docType: "dismissal_order", field: "cause_number", value: "2398804" },
    { file: "scan.pdf", docType: "dismissal_order", field: "disposition_date", value: "2022-03-11" },
    { file: "scan.pdf", docType: "dismissal_order", field: "offense_level", value: "class_b" },
    { file: "scan.pdf", docType: "dismissal_order", field: "offense_level", value: "class_a" },
  ] };

  it("confirms a scanned fact the page bears out, and corrects one it misread", () => {
    const r = result([fact("disposition_date", "2022-03-11", "needs_confirmation"), fact("cause_number", "2398204", "needs_confirmation")]);
    const keys = keyFacts(r.facts).map((k) => k.key);
    expect(confirmationsFor(r, truth)).toEqual({ [keys[0]!]: {}, [keys[1]!]: { value: "2398804" } });
  });

  it("fills in a fact the reader couldn't read, when the page has one answer", () => {
    const r = result([fact("cause_number", "", "illegible")]);
    expect(Object.values(confirmationsFor(r, truth))).toEqual([{ value: "2398804" }]);
  });

  it("leaves a misread alone when the page gives that field two different answers", () => {
    const r = result([fact("offense_level", "felony_3", "needs_confirmation")]);
    expect(confirmationsFor(r, truth)).toEqual({});
  });

  it("leaves a verified fact alone", () => {
    const r = result([fact("cause_number", "2398204", "verified")]);
    expect(confirmationsFor(r, truth)).toEqual({});
  });
});

