import { mkdtempSync, mkdirSync, readFileSync, readdirSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { describe, expect, it } from "vitest";
import { buildSeedSql, seedObjects } from "../../../scripts/seed-data.ts";
import { BASE, listCases, loadStore } from "../server/repo.ts";
import { openSqliteD1 } from "../server/sqlite-d1.ts";

const ROOT = resolve(import.meta.dirname, "../../..");
const SEED = join(ROOT, "seed");

/** A D1 stand-in with the migrations applied, as wrangler applies them before seeding. */
const freshDb = () => openSqliteD1(":memory:");

async function apply(db: ReturnType<typeof freshDb>, statements: string[]) {
  for (const s of statements) await db.prepare(s).run();
}

describe("buildSeedSql", () => {
  it("loads every checked client into the sample firm", async () => {
    const db = freshDb();
    await apply(db, await buildSeedSql(SEED));
    const ids = (await listCases(db, BASE)).map((c) => c.result.caseId).sort();
    expect(ids).toEqual(readdirSync(join(SEED, "cases")).map((f) => f.replace(/\.json$/, "")).sort());
  });

  it("can run twice: the second run replaces the sample firm instead of failing", async () => {
    const db = freshDb();
    await apply(db, await buildSeedSql(SEED));
    await apply(db, await buildSeedSql(SEED));
    expect((await listCases(db, BASE)).length).toBe(readdirSync(join(SEED, "cases")).length);
  });

  it("keeps a quote mark in a name, and the firm's records and directory", async () => {
    const dir = mkdtempSync(join(tmpdir(), "seed-"));
    mkdirSync(join(dir, "cases"));
    const one = JSON.parse(readFileSync(join(SEED, "cases", "bhatt-anish.json"), "utf8"));
    one.caseId = "obrien-sean";
    one.facts[0].value = "Sean O'Brien";
    writeFileSync(join(dir, "cases", "obrien-sean.json"), JSON.stringify(one));
    writeFileSync(
      join(dir, "firm.json"),
      JSON.stringify({ outreach: { "obrien-sean": { caseId: "obrien-sean", draft: { subject: "It's an update", body: "Hi Sean, it's Ana's office." }, checks: [], source: "ai", draftedAt: "2026-03-02T15:00:00.000Z" } }, messages: [{ id: "m_1", at: "2026-03-02T15:00:00.000Z", caseId: "obrien-sean", direction: "out", channel: "email", subject: "a", body: "b" }, { id: "m_2", at: "2026-03-03T15:00:00.000Z", caseId: "obrien-sean", direction: "in", channel: "portal", subject: "c", body: "d" }] }),
    );
    writeFileSync(join(dir, "directory.json"), JSON.stringify({ barNumber: "99000417", agencies: { "o'fallon police department": { mail: "1 Main St", email: "", source: "https://example.gov" } } }));
    const db = freshDb();
    await apply(db, await buildSeedSql(dir));
    const [c] = await listCases(db, BASE);
    expect(c!.result.facts[0]!.value).toBe("Sean O'Brien");
    const s = await loadStore(db, BASE);
    expect(s.outreach["obrien-sean"]!.draft.body).toBe("Hi Sean, it's Ana's office.");
    expect(s.messages.map((m) => m.id)).toEqual(["m_1", "m_2"]);
    expect(s.directory.barNumber).toBe("99000417");
    expect(s.directory.agencies["o'fallon police department"]!.mail).toBe("1 Main St");
  });
});

describe("seedObjects", () => {
  it("names every source PDF and every prepared page, plus the list of folders waiting to be read", () => {
    const objects = seedObjects(SEED, join(ROOT, "fixtures"));
    const keys = new Set(objects.map((o) => o.key));
    expect(keys.has("pdf/bhatt-anish/intake-sheet.pdf")).toBe(true);
    expect(keys.has("pdf/bell-marcus/cr-43-arrest-report.pdf")).toBe(true);
    expect(keys.has("pages/bell-marcus/manifest.json")).toBe(true);
    expect(keys.has("pages/bell-marcus/cr-43-arrest-report-p1.png")).toBe(true);
    const index = JSON.parse(objects.find((o) => o.key === "pages/index.json")!.body!);
    expect(index.folders.map((f: { caseId: string }) => f.caseId)).toContain("bell-marcus");
    expect(index.folders.find((f: { caseId: string }) => f.caseId === "bell-marcus").files).toContain("cr-43-arrest-report.pdf");
    for (const o of objects) expect(!!o.file !== !!o.body).toBe(true);
  });

  it("names every ready court form as forms/<id>.pdf", () => {
    const keys = new Set(seedObjects(SEED, join(ROOT, "fixtures"), join(ROOT, "forms", "ready")).map((o) => o.key));
    expect(keys.has("forms/crt-acr-101.pdf")).toBe(true);
    expect(keys.has("forms/firm-acquittal-petition.pdf")).toBe(true);
    expect(keys.has("forms/index.json")).toBe(false);
  });
});
