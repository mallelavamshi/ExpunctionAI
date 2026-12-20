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
  /**
   * The page has a text layer and also something drawn as an image (a signature, a handwritten
   * entry, a stamp, a pasted scan) that the text layer doesn't hold. It is read from its text and
   * its image together; what only the image shows is confirmed by the lawyer, like a scan.
   */
  imageContent?: true;
  /** Rendered page image, for pages without a text layer and pages with image content. */
  png?: Uint8Array;
};

/** How well the model could read a value: clear, partly readable (unsure), or unreadable. */
export type Legibility = "clear" | "unsure" | "illegible";

/** Degrees to turn a page clockwise to make it read upright. */
export type Rotation = 0 | 90 | 180 | 270;

/** Pages of one file that belong to one document, e.g. a 2-page order. */
export type Segment = {
  file: string;
  docType: DocType;
  pages: number[];
  confidence: number;
  model: string;
  /** What the paper calls itself, e.g. "Magistrate's Warning". */
  title?: string;
  /** Non-zero when the page image was turned. */
  rotation?: Rotation;
  /** Why Nexus gave no usable answer for this paper; its facts are left for the lawyer. */
  unread?: string;
};

/**
 * verified: the quote is on the page's text layer and backs the value.
 * needs_confirmation: read from a scan or partly legible, so code can't prove it; the quote backs the value, and the lawyer confirms it.
 * illegible: the value could not be read; kept with its page so the lawyer can type it in. Never trusted.
 * quote_not_found / value_mismatch: unverified; never used for eligibility.
 */
export type Verification = "verified" | "needs_confirmation" | "illegible" | "quote_not_found" | "value_mismatch";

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
  /** How legible the source was. Older stored facts may not say. */
  legibility?: Legibility;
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
