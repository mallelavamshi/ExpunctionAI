/**
 * A visitor's copy of the sample firm is made on their first visit. When the sample firm is seeded
 * again with different contents, their copy is refreshed on their next visit, so they see it.
 */
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { buildSeedSql } from "../../../scripts/seed-data.ts";
import { BASE, seedStampSql } from "../server/repo.ts";
import { browser, REPO, setup, waive } from "./helpers.ts";

const stampOf = (statements: string[]) => statements.find((s) => s.includes("'meta'"));

describe("a visitor's copy of the sample firm", () => {
  it("is refreshed in place once the sample firm is seeded again with new contents", async () => {
    const t = await setup();
    await t.env.DB.prepare(seedStampSql("first")).run();
    const a = browser(t);
    await a.check();
    const ws = a.ws;
    await waive(a.req, "bhatt-anish");
    expect((await a.check()).firm.payments).toHaveLength(1);

    await t.env.DB.prepare(seedStampSql("second")).run();
    const after = await a.check();
    expect(a.ws).toBe(ws);
    expect(after.firm.payments).toHaveLength(0);
  });

  it("keeps the visitor's own changes while the sample firm is the same", async () => {
    const t = await setup();
    await t.env.DB.prepare(seedStampSql("first")).run();
    const a = browser(t);
    await waive(a.req, "bhatt-anish");
    await t.env.DB.prepare(seedStampSql("first")).run();
    expect((await a.check()).firm.payments).toHaveLength(1);
  });
});

describe("seeding the sample firm", () => {
  it("stamps it with a fingerprint of what was seeded: the same seed, the same stamp", async () => {
    const seed = join(REPO, "seed");
    const one = stampOf(await buildSeedSql(seed));
    expect(one).toContain(`'${BASE}'`);
    expect(stampOf(await buildSeedSql(seed))).toBe(one);
    expect(stampOf(await buildSeedSql(seed, { firm: false }))).not.toBe(one);
  });
});
