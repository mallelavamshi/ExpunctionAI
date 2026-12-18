import pLimit from "p-limit";
import { buildSegments, classifyPage } from "./classify.ts";
import { extractSegment } from "./extract.ts";
import { RecordError } from "./nexus.ts";
import { rotatePng } from "./rotate.ts";
import type { AiEvent, CaseResult, Fact, PageInput, Verification } from "./types.ts";
import { verifyFact } from "./verify.ts";

export type Progress = (msg: string) => void;
export type ReadOptions = {
  concurrency?: number;
  onProgress?: Progress;
  /** The Nexus key for every call; without it, NEXUS_API_KEY from the environment. */
  apiKey?: string;
};

/**
 * Read one case's pages into facts with proof:
 * classify each page -> group pages into documents -> extract facts per document -> check each quote
 * against the page. No file system and no PDF library: this runs on Workers as well as Node.
 */
export async function readPages(caseId: string, pages: PageInput[], opts: ReadOptions = {}): Promise<CaseResult> {
  const t0 = performance.now();
  const limit = pLimit(opts.concurrency ?? 6);
  const say = opts.onProgress ?? (() => {});
  const events: AiEvent[] = [];
  const key = opts.apiKey ? { apiKey: opts.apiKey } : {};

  const files = [...new Set(pages.map((p) => p.file))];
  say(`${files.length} files, ${pages.length} pages (${pages.filter((p) => !p.hasTextLayer).length} scanned)`);

  /** Scans turned sideways or upside down, replaced by their upright image for extraction. */
  const upright = new Map<string, PageInput>();
  const pageKey = (file: string, page: number) => `${file}\u0000${page}`;
  const classified = await Promise.all(
    pages.map((p) =>
      limit(async () => {
        const r = await classifyPage(p, key).catch((e: unknown) => unusable(e));
        if ("unread" in r) {
          say(`couldn't sort ${p.file} p${p.page}: ${r.unread}`);
          return { docType: "other" as const, continues: false, confidence: 0, rotation: 0 as const, model: r.model, unread: r.unread };
        }
        events.push(r.event);
        say(`classified ${p.file} p${p.page}: ${r.docType}${r.title ? ` "${r.title}"` : ""} (${r.event.model})`);
        const rotation = p.hasTextLayer ? 0 : r.rotation;
        if (rotation !== 0 && p.png) {
          const rotated: PageInput = { ...p, png: await rotatePng(p.png, rotation) };
          upright.set(pageKey(p.file, p.page), rotated);
          const again = await classifyPage(rotated, key);
          events.push(again.event);
          say(`turned ${p.file} p${p.page} ${rotation}° upright: ${again.docType} (${again.event.model})`);
          return { ...again, rotation, model: again.event.model };
        }
        return { ...r, rotation, model: r.event.model };
      }),
    ),
  );
  const segments = buildSegments(pages, classified);

  const pageOf = (file: string, page: number) => pages.find((p) => p.file === file && p.page === page);
  const readPageOf = (file: string, page: number) => upright.get(pageKey(file, page)) ?? pageOf(file, page);
  const facts: Fact[] = [];
  await Promise.all(
    segments.map((seg) =>
      limit(async () => {
        if (seg.unread) return;
        const segPages = seg.pages.map((n) => readPageOf(seg.file, n)!);
        const r = await extractSegment(seg, segPages, key).catch((e: unknown) => unusable(e));
        if (!r) return;
        if ("unread" in r) {
          seg.unread = r.unread;
          say(`couldn't read ${seg.file} as ${seg.docType}: ${r.unread}`);
          return;
        }
        events.push(r.event);
        say(`read ${seg.file} as ${seg.docType}: ${r.facts.length} facts (${r.event.model})`);
        for (const f of r.facts) {
          const page = seg.pages.includes(f.page) ? pageOf(seg.file, f.page) : undefined;
          facts.push({ ...f, file: seg.file, docType: seg.docType, model: r.event.model, ...verifyFact(f, page) });
        }
      }),
    ),
  );

  /** A call with no usable answer: its tokens are logged, and the paper is left for the lawyer. Anything else is thrown. */
  function unusable(e: unknown): { unread: string; model: string } {
    if (!(e instanceof RecordError)) throw e;
    events.push(e.event);
    const why = e.message.slice(e.message.indexOf(": ") + 2).split("\n")[0]!.replace(/^✖\s*/, "").slice(0, 120);
    return { unread: `Nexus Auto gave no usable answer after ${e.event.attempts} tries (${why}).`, model: e.event.model };
  }

  const order = (f: Fact) => `${files.indexOf(f.file).toString().padStart(3, "0")}-${f.page}-${f.group}`;
  facts.sort((a, b) => order(a).localeCompare(order(b)));

  const verification: Record<Verification, number> = { verified: 0, needs_confirmation: 0, illegible: 0, quote_not_found: 0, value_mismatch: 0 };
  for (const f of facts) verification[f.verification]++;
  const models: Record<string, number> = {};
  for (const e of events) models[e.model] = (models[e.model] ?? 0) + 1;

  return {
    caseId,
    readAt: new Date().toISOString(),
    files: files.map((file) => {
      const ps = pages.filter((p) => p.file === file);
      return { file, pages: ps.length, scannedPages: ps.filter((p) => !p.hasTextLayer).map((p) => p.page) };
    }),
    segments,
    facts,
    events,
    totals: {
      ms: Math.round(performance.now() - t0),
      calls: events.length,
      tokensIn: events.reduce((s, e) => s + e.tokensIn, 0),
      tokensOut: events.reduce((s, e) => s + e.tokensOut, 0),
      models,
      verification,
    },
  };
}
