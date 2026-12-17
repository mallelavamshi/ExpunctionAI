export const DOC_TYPES = [
  "booking_sheet",
  "charging_instrument",
  "dismissal_order",
  "acquittal_judgment",
  "judgment_of_conviction",
  "deferred_adjudication_order",
  "discharge_order",
  "charge_declined",
  "dps_criminal_history",
  "docket_sheet",
  "intake_sheet",
  "other",
] as const;
export type DocType = (typeof DOC_TYPES)[number];

/** One page of one PDF in a case folder. */
export type PageInput = {
  file: string;
  /** 1-based page number inside the file. */
  page: number;
  /** Text from the PDF's own text layer. Empty for scans. */
  text: string;
  hasTextLayer: boolean;
  /** The page had a text layer, but it was bad OCR, so it is read from the image like a scan. */
  garbledText?: boolean;
  /** Rendered page image, only for pages without a text layer. */
  png?: Uint8Array;
};

/** Pages of one file that belong to one document, e.g. a 2-page order. */
export type Segment = {
  file: string;
  docType: DocType;
  pages: number[];
  confidence: number;
  model: string;
};

/**
 * verified: the quote is on the page's text layer and backs the value.
 * needs_confirmation: read from a scan, so code can't find the quote on the page; the quote backs the value, and the lawyer confirms it.
 * quote_not_found / value_mismatch: unverified; never used for eligibility.
 */
export type Verification = "verified" | "needs_confirmation" | "quote_not_found" | "value_mismatch";

export type Fact = {
  field: string;
  value: string;
  /** 1 unless the document lists several arrests or charges. */
  group: number;
  file: string;
  page: number;
  docType: DocType;
  quote: string;
  verification: Verification;
  note?: string;
  /** Model that read this fact, as reported by Nexus Auto. */
  model: string;
};

/** One call to Nexus Auto: the reader's steps, and the web app's drafting and review steps. */
export type AiEvent = {
  step: "classify" | "extract" | "outreach" | "explain" | "review";
  target: string;
  model: string;
  ms: number;
  tokensIn: number;
  tokensOut: number;
  attempts: number;
};

export type CaseResult = {
  caseId: string;
  readAt: string;
  files: { file: string; pages: number; scannedPages: number[] }[];
  segments: Segment[];
  facts: Fact[];
  events: AiEvent[];
  totals: {
    ms: number;
    calls: number;
    tokensIn: number;
    tokensOut: number;
    models: Record<string, number>;
    verification: Record<Verification, number>;
  };
};
