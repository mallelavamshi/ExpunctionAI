/** The Worker's bindings: the D1 database, the R2 bucket of page images and PDFs, and settings. */
import type { Db } from "./db.ts";

/** The part of an R2 bucket the app uses, so a Map can stand in for it in tests. */
export type R2Like = {
  get(key: string): Promise<{ arrayBuffer(): Promise<ArrayBuffer> } | null>;
  put(key: string, body: Uint8Array | string): Promise<unknown>;
};

export type Env = {
  DB: Db;
  FILES: R2Like;
  NEXUS_API_KEY?: string;
  /** "1" lets a seeding script pick the workspace (x-seed-workspace) and the time (x-seed-clock). */
  SEED_MODE?: string;
  /** "1" on the public site. */
  HOSTED?: string;
  /** With EMAIL_FROM, approved emails go out through Resend; without both, to the in-app mailbox. */
  RESEND_API_KEY?: string;
  EMAIL_FROM?: string;
  /** The portal pays through Stripe Checkout; without it, the in-app checkout records the fee. */
  STRIPE_SECRET_KEY?: string;
  /** Turns on POST /api/stripe/webhook, which records Checkout payments. */
  STRIPE_WEBHOOK_SECRET?: string;
  /** The static assets (landing page and dashboard), for paths the API doesn't own. */
  ASSETS?: { fetch(req: Request): Promise<Response> };
};
