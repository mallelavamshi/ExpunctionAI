import { readdirSync, readFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { PDFDocument } from "pdf-lib";
import { describe, expect, it } from "vitest";
import type { CaseResult } from "@expunction/reader/core";
import { createApp, type PacketFields } from "../server/api.ts";
import type { Env, R2Like } from "../server/env.ts";
import { FORM } from "../server/forms/maps.ts";
import { BASE, putCase } from "../server/repo.ts";
import { openSqliteD1 } from "../server/sqlite-d1.ts";
import type { Petition } from "../server/store.ts";
import { confirmationsFor } from "../../../scripts/story-check.ts";
import { waive } from "./helpers.ts";

const REPO = resolve(import.meta.dirname, "../../..");
/** A dismissed case whose every fact is verified: eligible under art. 55A.054. */
const CASE = "mcallister-devon";
const PETITION = `${CASE}__c1__expunction`;

function memR2(): R2Like {
  const map = new Map<string, Uint8Array>();
  return {
    async get(key) {
      const v = map.get(key);
      return v ? { arrayBuffer: async () => new Uint8Array(v).buffer } : null;
    },
    async put(key, body) {
      map.set(key, typeof body === "string" ? new TextEncoder().encode(body) : body);
    },
  };
}

/** The sample firm with one case, its PDFs, and the ready forms in R2 as `pnpm seed` uploads them. */
async function setup() {
  const env: Env = { DB: openSqliteD1(":memory:"), FILES: memR2() };
  const result = JSON.parse(readFileSync(join(REPO, "seed", "cases", `${CASE}.json`), "utf8")) as CaseResult;
  await putCase(env.DB, BASE, result, "cases");
  for (const f of result.files) await env.FILES.put(`pdf/${CASE}/${f.file}`, new Uint8Array(readFileSync(join(REPO, "fixtures", "cases", CASE, f.file))));
  const ready = join(REPO, "forms", "ready");
  for (const f of readdirSync(ready).filter((n) => n.endsWith(".pdf"))) await env.FILES.put(`forms/${f}`, new Uint8Array(readFileSync(join(ready, f))));
  const app = createApp();
  const execCtx = { waitUntil: () => {}, passThroughOnException() {}, props: {} };
  return { env, raw: (path: string, init: RequestInit = {}) => app.request(path, init, env, execCtx) };
}

/** A browser: keeps the xws cookie between requests (as in api.test.ts). */
function browser(t: Awaited<ReturnType<typeof setup>>) {
  let ws: string | undefined;
  const req = async (path: string, init: RequestInit & { json?: unknown } = {}): Promise<Response> => {
    if (!ws && path !== "/api/check") await req("/api/check", { json: {} });
    const headers = new Headers(init.headers);
    if (ws) headers.set("cookie", `xws=${ws}`);
    const { json, ...rest } = init;
    if (json !== undefined) {
      headers.set("content-type", "application/json");
      rest.body = JSON.stringify(json);
      rest.method ??= "POST";
    }
    const res = await t.raw(path, { ...rest, headers });
    const m = res.headers.get("set-cookie")?.match(/xws=([^;]+)/);
    if (m) ws = m[1];
    return res;
  };
  return { req };
}

/** What a careful lawyer confirms before drafting: each fact read from a page image that the answer key bears out. */
async function confirmFacts(req: (path: string, init?: RequestInit & { json?: unknown }) => Promise<Response>, caseId: string, result: CaseResult) {
  const truth = JSON.parse(readFileSync(join(REPO, "fixtures", "truth", `${caseId}.json`), "utf8"));
  for (const [key, answer] of Object.entries(confirmationsFor(result, truth))) expect((await req("/api/confirm", { json: { caseId, key, answer } })).status).toBe(200);
}

async function draft() {
  const b = browser(await setup());
  await confirmFacts(b.req, CASE, JSON.parse(readFileSync(join(REPO, "seed", "cases", `${CASE}.json`), "utf8")) as CaseResult);
  const directory = JSON.parse(readFileSync(join(REPO, "seed", "directory.json"), "utf8"));
  expect((await b.req("/api/directory", { method: "PUT", json: directory })).status).toBe(200);
  await waive(b.req, CASE);
  const res = await b.req("/api/petitions", { json: { caseId: CASE, chargeId: "C1", remedy: "expunction" } });
  expect(res.status).toBe(200);
  return { b, petition: (await res.json()) as Petition };
}

const packetOf = async (b: ReturnType<typeof browser>) => PDFDocument.load(new Uint8Array(await (await b.req(`/api/petitions/${PETITION}/packet.pdf`)).arrayBuffer()));
const fieldsOf = async (b: ReturnType<typeof browser>) => (await (await b.req(`/api/petitions/${PETITION}/fields`)).json()) as PacketFields;

// Each packet parses and fills three ~1.5 MB court forms; under the full suite's load that takes seconds.
describe("the packet-based petition API", { timeout: 60_000 }, () => {
  it("creates a petition from the official forms and serves its packet as a PDF", async () => {
    const { b, petition } = await draft();
    expect(petition.forms).toEqual([FORM.petitionDismissed, FORM.notice, FORM.orderDismissed]);
    expect(petition.text).toContain("Devon McAllister");
    const res = await b.req(`/api/petitions/${PETITION}/packet.pdf`);
    expect(res.status).toBe(200);
    expect(res.headers.get("content-type")).toBe("application/pdf");
    expect(res.headers.get("cache-control")).toBe("no-store");
    expect(res.headers.get("x-content-type-options")).toBe("nosniff");
    const pdf = await packetOf(b);
    expect(pdf.getForm().getTextField(`${FORM.petitionDismissed}.Text5`).getText()).toBe("Devon McAllister");
    expect(pdf.getForm().getTextField(`${FORM.orderDismissed}.Text First Charge CN`).getText()).toBe("17-CC-0419");
  });

  it("lists every field with its form, section, label, value and source, with the quote for facts", async () => {
    const { b } = await draft();
    const view = await fieldsOf(b);
    const name = view.fields.find((f) => f.key === `${FORM.petitionDismissed}/Text5`)!;
    expect(name).toMatchObject({ form: FORM.petitionDismissed, section: "1. Information about Petitioner", label: "My name is", value: "Devon McAllister", source: "fact" });
    expect(name.formTitle).toContain("CRT-ACR-101");
    const cause = view.fields.find((f) => f.key === `${FORM.petitionDismissed}/Text30`)!;
    expect(cause.quote).toContain("17-CC-0419");
    expect(view.fields.find((f) => f.key === `${FORM.petitionDismissed}/Text53`)).toMatchObject({ value: "Lake Jackson Police Department", source: "directory" });
    expect(view.clerk).toEqual(["cause number", "court number"]);
    expect(view.forLawyer).toBeGreaterThan(0);
  });

  it("puts the lawyer's change into the fields and the packet", async () => {
    const { b } = await draft();
    const key = `${FORM.petitionDismissed}/Text12`;
    const res = await b.req(`/api/petitions/${PETITION}/fields`, { method: "PUT", json: { fields: { [key]: "White (DPS: W)" } } });
    expect(res.status).toBe(200);
    const p = (await res.json()) as Petition;
    expect(p.fields?.[key]).toBe("White (DPS: W)");
    expect(p.text).toContain("My race is: White (DPS: W)");
    expect((await fieldsOf(b)).fields.find((f) => f.key === key)).toMatchObject({ value: "White (DPS: W)", source: "lawyer" });
    expect((await packetOf(b)).getForm().getTextField(`${FORM.petitionDismissed}.Text12`).getText()).toBe("White (DPS: W)");
  });

  it("turns down a field the packet doesn't have, and a box that isn't Yes or Off", async () => {
    const { b } = await draft();
    expect((await b.req(`/api/petitions/${PETITION}/fields`, { method: "PUT", json: { fields: { [`${FORM.petitionDismissed}/Nope`]: "x" } } })).status).toBe(400);
    expect((await b.req(`/api/petitions/${PETITION}/fields`, { method: "PUT", json: { fields: { [`${FORM.petitionDismissed}/Check Box7`]: "maybe" } } })).status).toBe(400);
  });

  it("refuses Mark ready while a field for the lawyer is empty, and allows it once they are filled", async () => {
    const { b } = await draft();
    const refused = await b.req(`/api/petitions/${PETITION}/status`, { json: { status: "ready" } });
    expect(refused.status).toBe(409);
    expect(((await refused.json()) as { error: string }).error).toMatch(/Fill every \[blank\]/);

    const blanks = (await fieldsOf(b)).fields.filter((f) => f.blank);
    const filled = Object.fromEntries(blanks.map((f) => [f.key, "Filled by counsel"]));
    expect((await b.req(`/api/petitions/${PETITION}/fields`, { method: "PUT", json: { fields: filled } })).status).toBe(200);
    expect((await fieldsOf(b)).forLawyer).toBe(0);
    expect((await b.req(`/api/petitions/${PETITION}/status`, { json: { status: "ready" } })).status).toBe(200);
  });

  it("puts the cause number on every form of the packet at filing", async () => {
    const { b } = await draft();
    const blanks = (await fieldsOf(b)).fields.filter((f) => f.blank);
    await b.req(`/api/petitions/${PETITION}/fields`, { method: "PUT", json: { fields: Object.fromEntries(blanks.map((f) => [f.key, "Filled by counsel"])) } });
    expect((await b.req(`/api/petitions/${PETITION}/status`, { json: { status: "ready" } })).status).toBe(200);
    const filed = await b.req(`/api/petitions/${PETITION}/status`, { json: { status: "filed", date: "2026-12-17", causeNumber: "2026-CV-0417" } });
    expect(filed.status).toBe(200);
    expect(((await filed.json()) as Petition).text).not.toContain("[assigned by the district clerk]");
    const form = (await packetOf(b)).getForm();
    for (const f of [`${FORM.petitionDismissed}.Text1`, `${FORM.notice}.Text1`, `${FORM.orderDismissed}.Text1`]) expect(form.getTextField(f).getText()).toBe("2026-CV-0417");
    expect((await b.req(`/api/petitions/${PETITION}/fields`, { method: "PUT", json: { fields: {} } })).status).toBe(409);
  });

  it("serves one filled form on its own, and 404 for a form the packet doesn't hold", async () => {
    const { b } = await draft();
    const res = await b.req(`/api/petitions/${PETITION}/forms/${FORM.notice}.pdf`);
    expect(res.status).toBe(200);
    expect(res.headers.get("content-type")).toBe("application/pdf");
    const one = await PDFDocument.load(new Uint8Array(await res.arrayBuffer()));
    const blank = await PDFDocument.load(new Uint8Array(readFileSync(join(REPO, "forms", "ready", `${FORM.notice}.pdf`))));
    expect(one.getPageCount()).toBe(blank.getPageCount());
    expect(one.getForm().getTextField(`${FORM.notice}.Text1`)).toBeTruthy();
    expect(one.getPageCount()).toBeLessThan((await packetOf(b)).getPageCount());
    expect((await b.req(`/api/petitions/${PETITION}/forms/crt-acr-999.pdf`)).status).toBe(404);
  });

  it("serves the exhibits on their own", async () => {
    const { b } = await draft();
    const res = await b.req(`/api/petitions/${PETITION}/forms/exhibits.pdf`);
    expect(res.status).toBe(200);
    expect((await PDFDocument.load(new Uint8Array(await res.arrayBuffer()))).getPageCount()).toBeGreaterThan(0);
  });

  it("locks an approved petition's fields and attestation until it is reopened", async () => {
    const { b } = await draft();
    const blanks = (await fieldsOf(b)).fields.filter((f) => f.blank);
    await b.req(`/api/petitions/${PETITION}/fields`, { method: "PUT", json: { fields: Object.fromEntries(blanks.map((f) => [f.key, "Filled by counsel"])) } });
    expect((await b.req(`/api/petitions/${PETITION}/status`, { json: { status: "ready" } })).status).toBe(200);
    const locked = await b.req(`/api/petitions/${PETITION}/fields`, { method: "PUT", json: { fields: { [`${FORM.petitionDismissed}/Text12`]: "W" } } });
    expect(locked.status).toBe(409);
    expect(((await locked.json()) as { error: string }).error).toBe("Reopen the petition to change it.");
    expect((await b.req(`/api/petitions/${PETITION}/attest`, { method: "POST" })).status).toBe(409);
    expect((await b.req(`/api/petitions/${PETITION}/status`, { json: { status: "draft" } })).status).toBe(200);
    expect((await b.req(`/api/petitions/${PETITION}/fields`, { method: "PUT", json: { fields: { [`${FORM.petitionDismissed}/Text12`]: "W" } } })).status).toBe(200);
  });

  it("puts the cover letter to the clerk first among the documents, and serves it on its own", async () => {
    const { b } = await draft();
    const view = (await fieldsOf(b)) as PacketFields & { documents: { doc: string; title: string }[] };
    expect(view.documents[0]).toEqual({ doc: "cover-letter", title: "Cover letter to the district clerk" });
    expect(view.documents.map((d) => d.doc)).toEqual(["cover-letter", FORM.petitionDismissed, FORM.notice, FORM.orderDismissed, "exhibits"]);
    const res = await b.req(`/api/petitions/${PETITION}/forms/cover-letter.pdf`);
    expect(res.status).toBe(200);
    expect((await PDFDocument.load(new Uint8Array(await res.arrayBuffer()))).getPageCount()).toBeGreaterThanOrEqual(1);
  });

  it("offers a letter per agency once the petition is granted, and records each one sent and confirmed", async () => {
    const { b } = await draft();
    expect(((await (await b.req(`/api/petitions/${PETITION}/letters`)).json()) as unknown[]).length).toBe(0);
    const blanks = (await fieldsOf(b)).fields.filter((f) => f.blank);
    await b.req(`/api/petitions/${PETITION}/fields`, { method: "PUT", json: { fields: Object.fromEntries(blanks.map((f) => [f.key, "Filled by counsel"])) } });
    await b.req(`/api/petitions/${PETITION}/status`, { json: { status: "ready" } });
    await b.req(`/api/petitions/${PETITION}/status`, { json: { status: "filed", date: "2026-12-01", causeNumber: "2026-CV-0417" } });
    expect((await b.req(`/api/petitions/${PETITION}/notices`, { json: { key: "dps", event: "sent", date: "2026-12-16" } })).status).toBe(409);
    await b.req(`/api/petitions/${PETITION}/status`, { json: { status: "granted", date: "2026-12-15" } });

    type L = { key: string; kind: string; to: string; sentOn?: string; confirmedOn?: string };
    const letters = (await (await b.req(`/api/petitions/${PETITION}/letters`)).json()) as L[];
    const dps = letters.find((l) => l.key === "dps")!;
    expect(dps.to).toMatch(/Department of Public Safety/);
    expect(letters.some((l) => l.kind === "background")).toBe(true);
    const pdf = await b.req(`/api/petitions/${PETITION}/letters/dps.pdf`);
    expect(pdf.status).toBe(200);
    expect(pdf.headers.get("content-type")).toBe("application/pdf");
    expect((await b.req(`/api/petitions/${PETITION}/letters/nope.pdf`)).status).toBe(404);

    expect((await b.req(`/api/petitions/${PETITION}/notices`, { json: { key: "dps", event: "confirmed", date: "2026-12-20" } })).status).toBe(409);
    const sent = await b.req(`/api/petitions/${PETITION}/notices`, { json: { key: "dps", event: "sent", date: "2026-12-16" } });
    expect(sent.status).toBe(200);
    expect(((await sent.json()) as Petition).history.at(-1)).toMatchObject({ date: "2026-12-16", note: `Sent to ${dps.to}` });
    const confirmed = await b.req(`/api/petitions/${PETITION}/notices`, { json: { key: "dps", event: "confirmed", date: "2026-12-28" } });
    expect(((await confirmed.json()) as Petition).history.at(-1)).toMatchObject({ date: "2026-12-28", note: `Confirmed by ${dps.to}` });
    const after = (await (await b.req(`/api/petitions/${PETITION}/letters`)).json()) as L[];
    expect(after.find((l) => l.key === "dps")).toMatchObject({ sentOn: "2026-12-16", confirmedOn: "2026-12-28" });
  });

  it("opens a petition drafted before the forms, building its fields from the case data", async () => {
    const t = await setup();
    const b = browser(t);
    await b.req("/api/check", { json: {} });
    // A petition as the seed stores them: text only, no forms.
    const { loadStore, saveStore } = await import("../server/repo.ts");
    const rows = (await t.env.DB.prepare("SELECT id FROM workspaces WHERE id != ?").bind(BASE).all<{ id: string }>()).results;
    const ws = rows[0]!.id;
    const before = await loadStore(t.env.DB, ws);
    const after = structuredClone(before);
    after.petitions[PETITION] = { id: PETITION, caseId: CASE, chargeId: "C1", remedy: "expunction", cite: "Tex. Code Crim. Proc. art. 55A.054", text: "CAUSE NO. [assigned by the district clerk]", draftedAt: "2026-01-02T15:00:00.000Z", status: "draft", history: [] };
    await saveStore(t.env.DB, ws, before, after);
    const view = await fieldsOf(b);
    expect(view.forms.map((f) => f.form)).toEqual([FORM.petitionDismissed, FORM.notice, FORM.orderDismissed]);
    expect(view.fields.find((f) => f.key === `${FORM.petitionDismissed}/Text5`)?.value).toBe("Devon McAllister");
    expect((await b.req(`/api/petitions/${PETITION}/packet.pdf`)).status).toBe(200);
  });
});
