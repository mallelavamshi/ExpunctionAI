import { readdirSync, readFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { PDFDict, PDFDocument, PDFName, PDFRawStream, StandardFonts } from "pdf-lib";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { CaseResult, PageManifest } from "@expunction/reader/core";
import { createApp, type CheckResponse } from "../server/api.ts";
import type { Env, R2Like } from "../server/env.ts";
import { openSqliteD1 } from "../server/sqlite-d1.ts";
import type { ImportJob, Petition } from "../server/store.ts";
import { confirmationsFor } from "../../../scripts/story-check.ts";
import { waive } from "./helpers.ts";

const REPO = resolve(import.meta.dirname, "../../..");
const JPEG = new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 0, 16, 0x4a, 0x46, 0x49, 0x46, 0, 1, 1, 0, 0, 1, 0, 1, 0, 0, 0xff, 0xd9]);
const PNG = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 13, 0x49, 0x48, 0x44, 0x52, 0, 0, 0, 1, 0, 0, 0, 1, 8, 0, 0, 0, 0]);
const TEXT = "IN THE COUNTY COURT AT LAW NO. 2 OF BRAZORIA COUNTY, TEXAS. ORDER OF DISMISSAL. The State moves to dismiss cause 17-CC-0419.";

/** An R2 stand-in whose keys the test can list. */
function memR2(): R2Like & { keys: () => string[] } {
  const map = new Map<string, Uint8Array>();
  return {
    async get(key) {
      const v = map.get(key);
      return v ? { arrayBuffer: async () => new Uint8Array(v).buffer } : null;
    },
    async put(key, body) {
      map.set(key, typeof body === "string" ? new TextEncoder().encode(body) : body);
    },
    keys: () => [...map.keys()].sort(),
  };
}

async function setup(extra: Partial<Env> = {}) {
  const files = memR2();
  const env: Env = { DB: openSqliteD1(":memory:"), FILES: files, ...extra };
  const app = createApp();
  const pending: Promise<unknown>[] = [];
  const execCtx = { waitUntil: (p: Promise<unknown>) => void pending.push(p), passThroughOnException() {}, props: {} };
  const settle = async () => {
    while (pending.length) await Promise.allSettled(pending.splice(0));
  };
  return { env, files, settle, raw: (path: string, init: RequestInit = {}) => app.request(path, init, env, execCtx) };
}
type Setup = Awaited<ReturnType<typeof setup>>;

/** A browser: keeps the xws cookie (as in api.test.ts). */
function browser(t: Setup) {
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
  return {
    req,
    get ws() {
      return ws!;
    },
    check: async () => (await (await req("/api/check", { json: {} })).json()) as CheckResponse,
    upload: (body: FormData) => req("/api/uploads", { method: "POST", body }),
  };
}

/** Answers every Nexus call with a usable tool call (as in api.test.ts). */
function stubNexus() {
  const seen = { calls: 0 };
  vi.stubGlobal(
    "fetch",
    vi.fn(async (_url: string, init: RequestInit) => {
      seen.calls++;
      const tool = (JSON.parse(String(init.body)) as { tools: { function: { name: string } }[] }).tools[0]!.function.name;
      const args =
        tool === "classify_page"
          ? { doc_type: "dismissal_order", title: "Order of Dismissal", rotation: 0, continues_previous_page: false, confidence: 0.9 }
          : tool === "record_facts"
            ? { facts: [] }
            : { issues: [] };
      return Response.json({
        model: "stub-model",
        choices: [{ message: { tool_calls: [{ function: { name: tool, arguments: JSON.stringify(args) } }] } }],
        usage: { prompt_tokens: 1, completion_tokens: 1 },
      });
    }),
  );
  return seen;
}

afterEach(() => {
  vi.unstubAllGlobals();
});

async function pdf(pages: number, size: [number, number] = [612, 792]): Promise<Uint8Array> {
  const doc = await PDFDocument.create();
  const font = await doc.embedFont(StandardFonts.Helvetica);
  for (let i = 0; i < pages; i++) doc.addPage(size).drawText(i === 0 ? "ORDER OF DISMISSAL" : "", { x: 40, y: size[1] - 60, size: 12, font });
  return doc.save();
}

type Part = { name: string; bytes: Uint8Array };
type Manifest = Omit<PageManifest, "caseId"> & { caseId?: string };

function form(name: string, files: Part[], manifest: Manifest, pages: Part[]): FormData {
  const fd = new FormData();
  fd.append("name", name);
  for (const f of files) fd.append("file", new Blob([new Uint8Array(f.bytes)]), f.name);
  fd.append("manifest", new Blob([JSON.stringify(manifest)], { type: "application/json" }), "manifest.json");
  for (const p of pages) fd.append("page", new Blob([new Uint8Array(p.bytes)], { type: "image/png" }), p.name);
  return fd;
}

/** A client's papers as the browser sends them: a 2-page PDF (a text page and a scan) and a phone photo. */
async function papers(name = "Rosa Quintero") {
  const files = [
    { name: "order-of-dismissal.pdf", bytes: await pdf(2) },
    { name: "photo.jpg", bytes: JPEG },
  ];
  const manifest: Manifest = {
    caseId: "",
    files: files.map((f) => f.name),
    pages: [
      { file: "order-of-dismissal.pdf", page: 1, text: TEXT, hasTextLayer: true },
      { file: "order-of-dismissal.pdf", page: 2, text: "", hasTextLayer: false, png: "order-of-dismissal-p2.png" },
      { file: "photo.jpg", page: 1, text: "", hasTextLayer: false, png: "photo-p1.png" },
    ],
  };
  const pages = [
    { name: "order-of-dismissal-p2.png", bytes: PNG },
    { name: "photo-p1.png", bytes: PNG },
  ];
  return { name, files, manifest, pages, body: () => form(name, files, manifest, pages) };
}

const errorOf = async (r: Response) => ((await r.json()) as { error: string }).error;

describe("uploading a client's papers", () => {
  it("stores the files and pages under the workspace, reads them with Nexus Auto and adds the case", async () => {
    const t = await setup({ NEXUS_API_KEY: "test-key" });
    const seen = stubNexus();
    const a = browser(t);
    await a.check();
    const r = await a.upload((await papers()).body());
    expect(r.status).toBe(200);
    const job = (await r.json()) as ImportJob;
    expect(job).toMatchObject({ caseId: "quintero-rosa", status: "running" });

    const dir = `uploads/${a.ws}/quintero-rosa`;
    expect(t.files.keys()).toEqual([`${dir}/files/order-of-dismissal.pdf`, `${dir}/files/photo.jpg`, `${dir}/manifest.json`, `${dir}/pages/order-of-dismissal-p2.png`, `${dir}/pages/photo-p1.png`]);
    const stored = JSON.parse(new TextDecoder().decode(await (await t.files.get(`${dir}/manifest.json`))!.arrayBuffer())) as PageManifest;
    expect(stored.caseId).toBe("quintero-rosa");

    await t.settle();
    const mine = await a.check();
    expect(mine.firm.imports[0]).toMatchObject({ id: job.id, status: "done" });
    expect(mine.firm.imports[0]!.error).toBeUndefined();
    const c = mine.cases.find((x) => x.caseId === "quintero-rosa")!;
    expect(c.source).toBe("inbox");
    expect(c.files.map((f) => f.file)).toEqual(["order-of-dismissal.pdf", "photo.jpg"]);
    expect(c.judgment).toBeDefined();
    expect(mine.firm.limits.importsLeft).toBe(2);
    expect(seen.calls).toBeGreaterThan(0);
  });

  it("keeps a typed page's image when signatures or handwriting sit on it, and refuses one sent without", async () => {
    const t = await setup({ NEXUS_API_KEY: "test-key" });
    stubNexus();
    const a = browser(t);
    await a.check();
    const files = [{ name: "order-of-dismissal.pdf", bytes: await pdf(1) }];
    const page = { file: "order-of-dismissal.pdf", page: 1, text: TEXT, hasTextLayer: true, imageContent: true as const };
    const ok = await a.upload(form("Rosa Quintero", files, { files: ["order-of-dismissal.pdf"], pages: [{ ...page, png: "order-of-dismissal-p1.png" }] }, [{ name: "order-of-dismissal-p1.png", bytes: PNG }]));
    expect(ok.status).toBe(200);
    const stored = JSON.parse(new TextDecoder().decode(await (await t.files.get(`uploads/${a.ws}/quintero-rosa/manifest.json`))!.arrayBuffer())) as PageManifest;
    expect(stored.pages[0]).toEqual({ ...page, png: "order-of-dismissal-p1.png" });

    const missing = await a.upload(form("Rosa Quintero", files, { files: ["order-of-dismissal.pdf"], pages: [page] }, []));
    expect(missing.status).toBe(400);
    expect(((await missing.json()) as { error: string }).error).toMatch(/page 1 of order-of-dismissal\.pdf has no image/);
    await t.settle();
  });

  it("gives a second client with the same name the next free id", async () => {
    const t = await setup({ NEXUS_API_KEY: "test-key" });
    stubNexus();
    const a = browser(t);
    expect(((await (await a.upload((await papers()).body())).json()) as ImportJob).caseId).toBe("quintero-rosa");
    await t.settle();
    expect(((await (await a.upload((await papers("Quintero, Rosa")).body())).json()) as ImportJob).caseId).toBe("quintero-rosa-2");
  });

  it("serves the uploaded files to their workspace only, images with their own type", async () => {
    const t = await setup({ NEXUS_API_KEY: "test-key" });
    stubNexus();
    const a = browser(t);
    await a.upload((await papers()).body());
    await t.settle();

    const doc = await a.req("/api/files/quintero-rosa/order-of-dismissal.pdf");
    expect(doc.status).toBe(200);
    expect(doc.headers.get("content-type")).toBe("application/pdf");
    const photo = await a.req("/api/files/quintero-rosa/photo.jpg");
    expect(photo.status).toBe(200);
    expect(photo.headers.get("content-type")).toBe("image/jpeg");
    expect(photo.headers.get("x-content-type-options")).toBe("nosniff");
    expect(photo.headers.get("cache-control")).toBe("no-store");
    expect(new Uint8Array(await photo.arrayBuffer())).toEqual(JPEG);
    expect((await a.req("/api/files/quintero-rosa/order-of-dismissal-p2.png")).status).toBe(404);

    const b = browser(t);
    expect((await b.req("/api/files/quintero-rosa/order-of-dismissal.pdf")).status).toBe(404);
    expect((await b.req("/api/files/quintero-rosa/photo.jpg")).status).toBe(404);
  });

  it("refuses a manifest naming a missing page image, a page image that isn't a PNG, too many pages, or a PDF that is really HTML", async () => {
    const t = await setup({ NEXUS_API_KEY: "test-key" });
    stubNexus();
    const a = browser(t);
    const p = await papers();

    const missing = await a.upload(form(p.name, p.files, p.manifest, p.pages.slice(0, 1)));
    expect(missing.status).toBe(400);
    expect(await errorOf(missing)).toContain("photo-p1.png");

    const notPng = await a.upload(form(p.name, p.files, p.manifest, [p.pages[0]!, { name: "photo-p1.png", bytes: JPEG }]));
    expect(notPng.status).toBe(400);
    expect(await errorOf(notPng)).toMatch(/photo-p1\.png isn't a PNG/);

    const big = { name: "big.pdf", bytes: await pdf(61) };
    const many: Manifest = { files: [big.name], pages: Array.from({ length: 61 }, (_, i) => ({ file: big.name, page: i + 1, text: TEXT, hasTextLayer: true })) };
    const tooMany = await a.upload(form(p.name, [big], many, []));
    expect(tooMany.status).toBe(400);
    expect(await errorOf(tooMany)).toMatch(/61 pages; at most 60/);

    const html = { name: "order.pdf", bytes: new TextEncoder().encode("<!DOCTYPE html><html><body>%PDF-1.7</body></html>") };
    const fake = await a.upload(form(p.name, [html], { files: [html.name], pages: [{ file: html.name, page: 1, text: TEXT, hasTextLayer: true }] }, []));
    expect(fake.status).toBe(400);
    expect(await errorOf(fake)).toMatch(/order\.pdf isn't a PDF, JPG or PNG/);

    expect(t.files.keys()).toEqual([]);
    expect((await a.check()).firm.limits.importsLeft).toBe(3);
  });

  it("without NEXUS_API_KEY answers 409 and stores nothing", async () => {
    const t = await setup();
    const a = browser(t);
    const r = await a.upload((await papers()).body());
    expect(r.status).toBe(409);
    expect(await errorOf(r)).toContain("NEXUS_API_KEY is not set");
    expect(t.files.keys()).toEqual([]);
    expect((await a.check()).firm.imports).toEqual([]);
  });

  it("refuses an upload once today's imports are used", async () => {
    const t = await setup({ NEXUS_API_KEY: "test-key" });
    stubNexus();
    const a = browser(t);
    for (let i = 0; i < 3; i++) {
      expect((await a.upload((await papers()).body())).status).toBe(200);
      await t.settle();
    }
    const fourth = await a.upload((await papers()).body());
    expect(fourth.status).toBe(429);
    expect(await errorOf(fourth)).toContain("midnight US Central");
  });
});

describe("the sample firm's files, beside uploads", () => {
  it("a waiting folder is still read from its prepared pages, and its id isn't given to an upload", async () => {
    const t = await setup({ NEXUS_API_KEY: "test-key" });
    stubNexus();
    await t.env.FILES.put("pages/index.json", JSON.stringify({ folders: [{ caseId: "quintero-rosa", files: ["order.pdf"] }] }));
    await t.env.FILES.put("pages/quintero-rosa/manifest.json", JSON.stringify({ caseId: "quintero-rosa", files: ["order.pdf"], pages: [{ file: "order.pdf", page: 1, text: TEXT, hasTextLayer: true }] } satisfies PageManifest));
    const a = browser(t);
    expect(((await (await a.upload((await papers()).body())).json()) as ImportJob).caseId).toBe("quintero-rosa-2");
    expect((await a.req("/api/imports", { json: { caseId: "quintero-rosa" } })).status).toBe(200);
    await t.settle();
    const imports = (await a.check()).firm.imports;
    expect(imports.map((j) => [j.caseId, j.status])).toEqual([
      ["quintero-rosa", "done"],
      ["quintero-rosa-2", "done"],
    ]);
  });

  it("serves a sample case's file from the shared pdf/ copy", async () => {
    const t = await setup();
    const { BASE, putCase } = await import("../server/repo.ts");
    const result = JSON.parse(readFileSync(join(REPO, "seed", "cases", "mcallister-devon.json"), "utf8")) as CaseResult;
    await putCase(t.env.DB, BASE, result, "cases");
    const file = result.files[0]!.file;
    const bytes = await pdf(1);
    await t.env.FILES.put(`pdf/mcallister-devon/${file}`, bytes);
    const res = await browser(t).req(`/api/files/mcallister-devon/${file}`);
    expect(res.status).toBe(200);
    expect(res.headers.get("content-type")).toBe("application/pdf");
    expect(new Uint8Array(await res.arrayBuffer())).toEqual(bytes);
  });
});

/** What a careful lawyer confirms before drafting: each fact read from a page image that the answer key bears out. */
async function confirmFacts(req: (path: string, init?: RequestInit & { json?: unknown }) => Promise<Response>, caseId: string, result: CaseResult, renamed?: { from: string; to: string }) {
  const truth = JSON.parse(readFileSync(join(REPO, "fixtures", "truth", `${caseId}.json`), "utf8"));
  for (const [key, answer] of Object.entries(confirmationsFor(result, truth))) {
    const k = renamed ? key.replaceAll(renamed.from, renamed.to) : key;
    expect((await req("/api/confirm", { json: { caseId, key: k, answer } })).status).toBe(200);
  }
}

describe("the petition packet of an uploaded case", { timeout: 60_000 }, () => {
  it("copies the exhibit pages from the upload", async () => {
    const t = await setup({ NEXUS_API_KEY: "test-key" });
    stubNexus();
    const ready = join(REPO, "forms", "ready");
    for (const f of readdirSync(ready).filter((n) => n.endsWith(".pdf"))) await t.env.FILES.put(`forms/${f}`, new Uint8Array(readFileSync(join(ready, f))));
    const a = browser(t);
    await a.check();

    // The client's dismissal order, on paper of an odd size so its page can be told apart in the packet.
    const order = { name: "motion-and-order-to-dismiss.pdf", bytes: await pdf(1, [500, 700]) };
    const manifest: Manifest = { files: [order.name], pages: [{ file: order.name, page: 1, text: TEXT, hasTextLayer: true }] };
    const job = (await (await a.upload(form("Devon McAllister", [order], manifest, []))).json()) as ImportJob;
    expect(job.caseId).toBe("mcallister-devon");
    await t.settle();

    // What the reader found in it: the sample firm's reading of the same client, its scanned facts confirmed.
    const { putCase } = await import("../server/repo.ts");
    const result = JSON.parse(readFileSync(join(REPO, "seed", "cases", "mcallister-devon.json"), "utf8")) as CaseResult;
    await putCase(t.env.DB, a.ws, result, "inbox");
    await confirmFacts(a.req, "mcallister-devon", result);
    const directory = JSON.parse(readFileSync(join(REPO, "seed", "directory.json"), "utf8"));
    expect((await a.req("/api/directory", { method: "PUT", json: directory })).status).toBe(200);
    await waive(a.req, "mcallister-devon");
    const drafted = await a.req("/api/petitions", { json: { caseId: "mcallister-devon", chargeId: "C1", remedy: "expunction" } });
    expect(drafted.status).toBe(200);
    const p = (await drafted.json()) as Petition;

    expect(t.files.keys().some((k) => k.startsWith("pdf/"))).toBe(false);
    const res = await a.req(`/api/petitions/${p.id}/packet.pdf`);
    expect(res.status).toBe(200);
    const packet = await PDFDocument.load(new Uint8Array(await res.arrayBuffer()));
    const last = packet.getPage(packet.getPageCount() - 1).getSize();
    expect([Math.round(last.width), Math.round(last.height)]).toEqual([500, 700]);
  });

  it("puts a photographed dismissal order in as a letter-size page", async () => {
    const t = await setup({ NEXUS_API_KEY: "test-key" });
    stubNexus();
    const ready = join(REPO, "forms", "ready");
    for (const f of readdirSync(ready).filter((n) => n.endsWith(".pdf"))) await t.env.FILES.put(`forms/${f}`, new Uint8Array(readFileSync(join(ready, f))));
    const a = browser(t);
    await a.check();
    const { grayPng } = await import("../src/upload/png.ts");
    const photo = { name: "order-of-dismissal.png", bytes: await grayPng(new Uint8Array(40 * 30).fill(200), 40, 30) };
    const page = { name: "order-of-dismissal-p1.png", bytes: photo.bytes };
    const manifest: Manifest = { files: [photo.name], pages: [{ file: photo.name, page: 1, text: "", hasTextLayer: false, png: page.name }] };
    expect((await a.upload(form("Devon McAllister", [photo], manifest, [page]))).status).toBe(200);
    await t.settle();

    const { putCase } = await import("../server/repo.ts");
    const json = readFileSync(join(REPO, "seed", "cases", "mcallister-devon.json"), "utf8").replaceAll("motion-and-order-to-dismiss.pdf", photo.name);
    await putCase(t.env.DB, a.ws, JSON.parse(json) as CaseResult, "inbox");
    const original = JSON.parse(readFileSync(join(REPO, "seed", "cases", "mcallister-devon.json"), "utf8")) as CaseResult;
    await confirmFacts(a.req, "mcallister-devon", original, { from: "motion-and-order-to-dismiss.pdf", to: photo.name });
    await a.req("/api/directory", { method: "PUT", json: JSON.parse(readFileSync(join(REPO, "seed", "directory.json"), "utf8")) });
    await waive(a.req, "mcallister-devon");
    const p = (await (await a.req("/api/petitions", { json: { caseId: "mcallister-devon", chargeId: "C1", remedy: "expunction" } })).json()) as Petition;
    const res = await a.req(`/api/petitions/${p.id}/packet.pdf`);
    expect(res.status).toBe(200);
    const packet = await PDFDocument.load(new Uint8Array(await res.arrayBuffer()));
    const last = packet.getPage(packet.getPageCount() - 1);
    expect(last.getSize()).toEqual({ width: 612, height: 792 });
    // The photo itself is on that page: a 40 × 30 image.
    const xobjects = last.node.Resources()?.lookup(PDFName.of("XObject"), PDFDict);
    const sizes = (xobjects?.values() ?? []).map((ref) => (packet.context.lookup(ref) as PDFRawStream).dict).map((d) => `${d.get(PDFName.of("Width"))}x${d.get(PDFName.of("Height"))}`);
    expect(sizes).toContain("40x30");
  });
});
