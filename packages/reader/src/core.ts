/**
 * Everything the reader offers that runs on Cloudflare Workers: no file system, no PDF library.
 * Import "@expunction/reader/core" from Worker code; "@expunction/reader" adds readCase (Node).
 */
export { readPages, type Progress, type ReadOptions } from "./read-pages.ts";
export { loadPreparedPages, type PageManifest, type PreparedPage } from "./prepared.ts";
export { record, RecordError, type Message } from "./nexus.ts";
export { verifyFact, findQuote, datesIn, valueSupported, normalizeText } from "./verify.ts";
export { FIELDS, FIELDS_BY_TYPE } from "./fields.ts";
export { looksGarbled, MIN_TEXT_CHARS, textLayerOf } from "./page-text.ts";
export * from "./types.ts";
