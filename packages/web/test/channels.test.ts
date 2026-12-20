import { createHmac } from "node:crypto";
import { readFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { CaseResult } from "@expunction/reader/core";
import { createApp, type CheckResponse } from "../server/api.ts";
import { inAppTransport, resendTransport } from "../server/channels/email.ts";
import { stripeCheckout, verifyStripeSignature } from "../server/channels/payments.ts";
import type { Env, R2Like } from "../server/env.ts";
import { BASE, loadStore, putCase } from "../server/repo.ts";
import { openSqliteD1 } from "../server/sqlite-d1.ts";

const REPO = resolve(import.meta.dirname, "../../..");
const AS_OF = "2026-12-17";
const RESEND_KEY = "re_test_not_a_real_key";
const STRIPE_KEY = "sk_test_not_a_real_key";
const WEBHOOK_SECRET = "whsec_test_not_a_real_secret";

afterEach(() => {
  vi.unstubAllGlobals();
});

// ---------- adapters ----------

describe("resendTransport", () => {
  it("POSTs the email to Resend and returns its id", async () => {
    const fetchImpl = vi.fn(async (_url: string | URL | Request, _init?: RequestInit) => Response.json({ id: "re_123" }));
    const t = resendTransport(RESEND_KEY, "Firm <office@firm.test>", fetchImpl as typeof fetch);
    expect(t.name).toBe("resend");
    const r = await t.send({ to: "anish.bhatt@example.com", subject: "Hello", text: "Body" });
    expect(r).toEqual({ id: "re_123" });
    expect(fetchImpl).toHaveBeenCalledTimes(1);
    const [url, init] = fetchImpl.mock.calls[0]!;
    expect(String(url)).toBe("https://api.resend.com/emails");
    expect(init!.method).toBe("POST");
    const headers = new Headers(init!.headers);
    expect(headers.get("authorization")).toBe(`Bearer ${RESEND_KEY}`);
    expect(headers.get("content-type")).toBe("application/json");
    expect(JSON.parse(String(init!.body))).toEqual({ from: "Firm <office@firm.test>", to: ["anish.bhatt@example.com"], subject: "Hello", text: "Body" });
  });

  it("throws on a 422 with the status and Resend's message, never the key", async () => {
    const fetchImpl = vi.fn(async () => Response.json({ name: "validation_error", message: "Invalid `to` field." }, { status: 422 }));
    const t = resendTransport(RESEND_KEY, "office@firm.test", fetchImpl as typeof fetch);
    const err = await t.send({ to: "x", subject: "s", text: "t" }).then(
      () => null,
      (e: Error) => e,
    );
    expect(err).toBeInstanceOf(Error);
    expect(err!.message).toContain("422");
    expect(err!.message).toContain("Invalid `to` field.");
    expect(err!.message).not.toContain(RESEND_KEY);
  });

  it("the in-app transport delivers without any network", async () => {
    const t = inAppTransport();
    expect(t.name).toBe("in_app");
    expect((await t.send({ to: "a@example.com", subject: "s", text: "t" })).id).toMatch(/^inapp_/);
  });
});

describe("stripeCheckout", () => {
  it("creates a Checkout session with the fee, the case and both URLs", async () => {
    const fetchImpl = vi.fn(async (_url: string | URL | Request, _init?: RequestInit) => Response.json({ id: "cs_test_1", url: "https://checkout.stripe.com/c/pay/cs_test_1" }));
    const s = await stripeCheckout(STRIPE_KEY, fetchImpl as typeof fetch).createSession({
      amountCents: 150000,
      caseId: "bhatt-anish",
      token: "p_abc12345",
      successUrl: "https://x.test/app/#/portal/p_abc12345?paid=1",
      cancelUrl: "https://x.test/app/#/portal/p_abc12345",
    });
    expect(s).toEqual({ id: "cs_test_1", url: "https://checkout.stripe.com/c/pay/cs_test_1" });
    expect(fetchImpl).toHaveBeenCalledTimes(1);
    const [url, init] = fetchImpl.mock.calls[0]!;
    expect(String(url)).toBe("https://api.stripe.com/v1/checkout/sessions");
    expect(init!.method).toBe("POST");
    const headers = new Headers(init!.headers);
    expect(headers.get("authorization")).toBe(`Bearer ${STRIPE_KEY}`);
    expect(headers.get("content-type")).toBe("application/x-www-form-urlencoded");
    const form = new URLSearchParams(String(init!.body));
    expect(form.get("mode")).toBe("payment");
    expect(form.get("line_items[0][quantity]")).toBe("1");
    expect(form.get("line_items[0][price_data][currency]")).toBe("usd");
    expect(form.get("line_items[0][price_data][unit_amount]")).toBe("150000");
    expect(form.get("line_items[0][price_data][product_data][name]")).toBe("Record-clearing petition, flat fee");
    expect(form.get("client_reference_id")).toBe("bhatt-anish");
    expect(form.get("metadata[caseId]")).toBe("bhatt-anish");
    expect(form.get("metadata[token]")).toBe("p_abc12345");
    expect(form.get("success_url")).toBe("https://x.test/app/#/portal/p_abc12345?paid=1");
    expect(form.get("cancel_url")).toBe("https://x.test/app/#/portal/p_abc12345");
  });

  it("throws with the status and Stripe's message, never the secret", async () => {
    const fetchImpl = vi.fn(async () => Response.json({ error: { message: "Invalid API Key provided" } }, { status: 401 }));
    const err = await stripeCheckout(STRIPE_KEY, fetchImpl as typeof fetch)
      .createSession({ amountCents: 1, caseId: "c", token: "t", successUrl: "https://a", cancelUrl: "https://b" })
      .then(
        () => null,
        (e: Error) => e,
      );
    expect(err!.message).toContain("401");
    expect(err!.message).toContain("Invalid API Key provided");
    expect(err!.message).not.toContain(STRIPE_KEY);
  });
});

function sign(payload: string, secret: string, t: number) {
  return `t=${t},v1=${createHmac("sha256", secret).update(`${t}.${payload}`).digest("hex")}`;
}

describe("verifyStripeSignature", () => {
  const t = 1_800_000_000;
  const payload = JSON.stringify({ id: "evt_1", type: "checkout.session.completed" });

  it("accepts a header signed with the secret", async () => {
    expect(await verifyStripeSignature(payload, sign(payload, WEBHOOK_SECRET, t), WEBHOOK_SECRET, 300, t + 10)).toBe(true);
    // Any one of several v1 signatures may match.
    expect(await verifyStripeSignature(payload, `t=${t},v1=${"0".repeat(64)},${sign(payload, WEBHOOK_SECRET, t).split(",")[1]}`, WEBHOOK_SECRET, 300, t + 10)).toBe(true);
  });

  it("rejects a changed payload, a wrong secret, a stale time and a malformed header", async () => {
    const header = sign(payload, WEBHOOK_SECRET, t);
    expect(await verifyStripeSignature(payload + " ", header, WEBHOOK_SECRET, 300, t + 10)).toBe(false);
    expect(await verifyStripeSignature(payload, sign(payload, "whsec_other", t), WEBHOOK_SECRET, 300, t + 10)).toBe(false);
    expect(await verifyStripeSignature(payload, header, WEBHOOK_SECRET, 300, t + 301)).toBe(false);
    for (const bad of ["", "garbage", `t=${t}`, "v1=abc", `t=abc,v1=${header.split("v1=")[1]}`, `t=${t},v1=zz`]) {
      expect(await verifyStripeSignature(payload, bad, WEBHOOK_SECRET, 300, t + 10)).toBe(false);
    }
  });
});

// ---------- the API with and without keys ----------

const memR2 = (): R2Like => {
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
};

async function setup(extra: Partial<Env> = {}) {
  const env: Env = { DB: openSqliteD1(":memory:"), FILES: memR2(), ...extra };
  const result = JSON.parse(readFileSync(join(REPO, "seed", "cases", "bhatt-anish.json"), "utf8")) as CaseResult;
  await putCase(env.DB, BASE, result, "cases");
  const app = createApp();
  const execCtx = { waitUntil() {}, passThroughOnException() {}, props: {} };
  return { env, raw: (path: string, init: RequestInit = {}) => app.request(path, init, env, execCtx) };
}

type Setup = Awaited<ReturnType<typeof setup>>;

function browser(t: Setup) {
  let ws: string | undefined;
  const req = async (path: string, init: RequestInit & { json?: unknown } = {}): Promise<Response> => {
    // Like the dashboard, which opens with a check: that is what makes the visitor's copy of the firm.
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
    check: async () => (await (await req("/api/check", { json: { asOf: AS_OF } })).json()) as CheckResponse,
  };
}

const anish = (r: CheckResponse) => r.cases.find((c) => c.caseId === "bhatt-anish")!;

/** Draft and send bhatt-anish's email; returns the portal token. */
async function sendEmail(a: ReturnType<typeof browser>) {
  expect((await a.req("/api/outreach/bhatt-anish/draft", { method: "POST" })).status).toBe(200);
  const sent = await a.req("/api/outreach/bhatt-anish/send", { method: "POST" });
  expect(sent.status).toBe(200);
  return ((await sent.json()) as { token: string }).token;
}

/** From the sent email to a client who said yes; returns the portal session. */
async function sayYes(t: Setup, a: ReturnType<typeof browser>, token: string) {
  const c = anish(await a.check());
  expect((await t.raw(`/api/portal/${token}`)).status).toBe(200);
  const v = await t.raw(`/api/portal/${token}/verify`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ lastName: c.lead.lastName, dob: c.judgment.person.dateOfBirth }),
  });
  expect(v.status).toBe(200);
  const { session } = (await v.json()) as { session: string };
  expect((await yes(t, token, session, "4410 Westheimer Rd., Apt. 12, Houston, TX 77027")).status).toBe(200);
  return session;
}

/** The client says yes on their page, giving the mailing address the court should use. */
function yes(t: Setup, token: string, session: string, address?: string) {
  return t.raw(`/api/portal/${token}/yes`, {
    method: "POST",
    headers: { "x-portal-session": session, "content-type": "application/json" },
    body: JSON.stringify(address === undefined ? {} : { address }),
  });
}

function noNetwork() {
  const f = vi.fn(async () => {
    throw new Error("fetch must not be called");
  });
  vi.stubGlobal("fetch", f);
  return f;
}

describe("the client's mailing address", () => {
  it("is asked for when they say yes, prefilled from the file, and kept for the petition", async () => {
    const t = await setup();
    noNetwork();
    const a = browser(t);
    const token = await sendEmail(a);
    const c = anish(await a.check());
    const v = await t.raw(`/api/portal/${token}/verify`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ lastName: c.lead.lastName, dob: c.judgment.person.dateOfBirth }),
    });
    const { session, addressOnFile } = (await v.json()) as { session: string; addressOnFile: string | null };
    expect(addressOnFile).toBeTruthy(); // the address at arrest from the intake sheet, to confirm or change

    for (const bad of [undefined, "", "   ", "x".repeat(201)]) {
      const r = await yes(t, token, session, bad);
      expect(r.status).toBe(400);
      expect(((await r.json()) as { error: string }).error).toBe("Give the mailing address where the court can reach you.");
    }
    const ok = await yes(t, token, session, "  4410 Westheimer Rd., Apt. 12, Houston, TX 77027 ");
    expect(ok.status).toBe(200);
    expect(((await ok.json()) as { address: string }).address).toBe("4410 Westheimer Rd., Apt. 12, Houston, TX 77027");
    const store = await loadStore(t.env.DB, a.ws);
    expect(store.portals[token]!.address).toBe("4410 Westheimer Rd., Apt. 12, Houston, TX 77027");
    expect(store.messages.at(-1)!.body).toContain("4410 Westheimer Rd., Apt. 12, Houston, TX 77027");
  });
});

describe("channels without keys", () => {
  it("delivers to the in-app mailbox and records the in-app checkout", async () => {
    const t = await setup();
    const f = noNetwork();
    const a = browser(t);
    const first = await a.check();
    expect(first.firm.channels).toEqual({ email: "in_app", payments: "in_app" });
    const token = await sendEmail(a);
    expect(anish(await a.check()).lead.outreach).toMatchObject({ deliveredVia: "in_app", deliveryId: expect.stringMatching(/^inapp_/) });
    const session = await sayYes(t, a, token);
    const pay = await t.raw(`/api/portal/${token}/pay`, { method: "POST", headers: { "x-portal-session": session } });
    expect(pay.status).toBe(200);
    const paid = (await pay.json()) as { paidAt: string | null; offer: { checkout: string } };
    expect(paid.paidAt).toBeTruthy();
    expect(paid.offer.checkout).toBe("in_app");
    const after = await a.check();
    expect(after.firm.payments).toHaveLength(1);
    expect(after.firm.payments[0]).toMatchObject({ method: "in_app_checkout", amount: 1500 });
    expect(f).not.toHaveBeenCalled();
  });

  it("the webhook is not found without a webhook secret, and makes no workspace", async () => {
    const t = await setup();
    const r = await t.raw("/api/stripe/webhook", { method: "POST", body: "{}" });
    expect(r.status).toBe(404);
    expect(r.headers.get("set-cookie")).toBeNull();
  });
});

describe("Resend, when its key is set", () => {
  it("sends the approved draft through Resend to the client's address", async () => {
    const t = await setup({ RESEND_API_KEY: RESEND_KEY, EMAIL_FROM: "Quintavalle <office@firm.test>" });
    const calls: { to: string[]; text: string }[] = [];
    vi.stubGlobal(
      "fetch",
      vi.fn(async (url: string | URL | Request, init?: RequestInit) => {
        if (String(url) !== "https://api.resend.com/emails") throw new Error(`unexpected fetch ${String(url)}`);
        calls.push(JSON.parse(String(init!.body)));
        return Response.json({ id: "re_sent_1" });
      }),
    );
    const a = browser(t);
    expect((await a.check()).firm.channels).toEqual({ email: "resend", payments: "in_app" });
    const token = await sendEmail(a);
    expect(calls).toHaveLength(1);
    const c = anish(await a.check());
    expect(calls[0]!.to).toEqual([c.lead.email]);
    expect(calls[0]!.text).toContain(`/app/#/portal/${token}`);
    expect(c.lead.outreach).toMatchObject({ deliveredVia: "resend", deliveryId: "re_sent_1" });
  });

  it("answers 502 and records nothing when Resend refuses", async () => {
    const t = await setup({ RESEND_API_KEY: RESEND_KEY, EMAIL_FROM: "office@firm.test" });
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => Response.json({ message: "The domain is not verified." }, { status: 403 })),
    );
    const a = browser(t);
    expect((await a.req("/api/outreach/bhatt-anish/draft", { method: "POST" })).status).toBe(200);
    const r = await a.req("/api/outreach/bhatt-anish/send", { method: "POST" });
    expect(r.status).toBe(502);
    const { error } = (await r.json()) as { error: string };
    expect(error).toContain("The email couldn't be sent");
    expect(error).not.toContain(RESEND_KEY);
    const c = anish(await a.check());
    expect(c.lead.outreach?.sentAt).toBeUndefined();
    expect(c.lead.portal).toBeUndefined();
  });
});

describe("Stripe, when its keys are set", () => {
  it("without the webhook secret, payments stay in the app, since Stripe's confirmation couldn't be checked", async () => {
    const t = await setup({ STRIPE_SECRET_KEY: STRIPE_KEY });
    vi.stubGlobal("fetch", vi.fn(async () => { throw new Error("no call to Stripe expected"); }));
    const a = browser(t);
    expect((await a.check()).firm.channels).toEqual({ email: "in_app", payments: "in_app" });
    const token = await sendEmail(a);
    const session = await sayYes(t, a, token);
    const offered = await t.raw(`/api/portal/${token}/details`, { headers: { "x-portal-session": session } });
    expect(((await offered.json()) as { offer: { checkout: string } }).offer.checkout).toBe("in_app");
    const pay = await t.raw(`/api/portal/${token}/pay`, { method: "POST", headers: { "x-portal-session": session } });
    expect(pay.status).toBe(200);
    expect(await pay.json()).not.toHaveProperty("checkoutUrl");
    expect((await a.check()).firm.payments).toHaveLength(1);
  });

  it("pay answers a Checkout URL; the signed webhook records one payment, once", async () => {
    const t = await setup({ STRIPE_SECRET_KEY: STRIPE_KEY, STRIPE_WEBHOOK_SECRET: WEBHOOK_SECRET });
    const forms: URLSearchParams[] = [];
    vi.stubGlobal(
      "fetch",
      vi.fn(async (url: string | URL | Request, init?: RequestInit) => {
        if (String(url) !== "https://api.stripe.com/v1/checkout/sessions") throw new Error(`unexpected fetch ${String(url)}`);
        forms.push(new URLSearchParams(String(init!.body)));
        return Response.json({ id: "cs_test_9", url: "https://checkout.stripe.com/c/pay/cs_test_9" });
      }),
    );
    const a = browser(t);
    expect((await a.check()).firm.channels).toEqual({ email: "in_app", payments: "stripe" });
    const token = await sendEmail(a);
    const session = await sayYes(t, a, token);

    const offered = await t.raw(`/api/portal/${token}/details`, { headers: { "x-portal-session": session } });
    expect(((await offered.json()) as { offer: { checkout: string } }).offer.checkout).toBe("stripe");
    const pay = await t.raw(`/api/portal/${token}/pay`, { method: "POST", headers: { "x-portal-session": session } });
    expect(pay.status).toBe(200);
    expect(await pay.json()).toEqual({ checkoutUrl: "https://checkout.stripe.com/c/pay/cs_test_9" });
    expect(forms).toHaveLength(1);
    expect(forms[0]!.get("line_items[0][price_data][unit_amount]")).toBe("150000");
    expect(forms[0]!.get("metadata[token]")).toBe(token);
    expect(forms[0]!.get("success_url")).toMatch(new RegExp(`/app/#/portal/${token}\\?paid=1$`));
    expect((await a.check()).firm.payments).toHaveLength(0);

    const event = JSON.stringify({
      id: "evt_1",
      type: "checkout.session.completed",
      data: { object: { id: "cs_test_9", amount_total: 150000, payment_status: "paid", client_reference_id: "bhatt-anish", metadata: { caseId: "bhatt-anish", token } } },
    });
    const now = Math.floor(Date.now() / 1000);
    const hook = (body: string, sig: string) => t.raw("/api/stripe/webhook", { method: "POST", headers: { "stripe-signature": sig, "content-type": "application/json" }, body });

    const forged = await hook(event, sign(event, "whsec_wrong", now));
    expect(forged.status).toBe(400);
    expect(await forged.json()).toEqual({ error: "bad signature" });
    expect((await loadStore(t.env.DB, a.ws)).payments).toHaveLength(0);

    const before = (await t.env.DB.prepare("SELECT COUNT(*) AS n FROM workspaces").first<{ n: number }>())!.n;
    for (let i = 0; i < 2; i++) {
      const r = await hook(event, sign(event, WEBHOOK_SECRET, now));
      expect(r.status).toBe(200);
      expect(r.headers.get("set-cookie")).toBeNull();
    }
    expect((await t.env.DB.prepare("SELECT COUNT(*) AS n FROM workspaces").first<{ n: number }>())!.n).toBe(before);

    const store = await loadStore(t.env.DB, a.ws);
    expect(store.payments).toHaveLength(1);
    expect(store.payments[0]).toMatchObject({ caseId: "bhatt-anish", method: "stripe", amount: 1500, note: "Paid with Stripe Checkout" });
    expect(store.portals[token]!.paidAt).toBeTruthy();
    expect(store.messages.filter((m) => m.subject.startsWith("Payment from"))).toHaveLength(1);
    expect(anish(await a.check()).lead.stage).toBe("paid");

    const other = JSON.stringify({ id: "evt_2", type: "payment_intent.created", data: { object: {} } });
    const ignored = await hook(other, sign(other, WEBHOOK_SECRET, now));
    expect(ignored.status).toBe(200);
    expect(await ignored.json()).toEqual({ ok: true });
    expect((await loadStore(t.env.DB, a.ws)).payments).toHaveLength(1);
  });
  it("waits for a delayed payment method to settle before recording it", async () => {
    const t = await setup({ STRIPE_SECRET_KEY: STRIPE_KEY, STRIPE_WEBHOOK_SECRET: WEBHOOK_SECRET });
    vi.stubGlobal("fetch", vi.fn(async () => Response.json({ id: "cs_test_7", url: "https://checkout.stripe.com/c/pay/cs_test_7" })));
    const a = browser(t);
    const token = await sendEmail(a);
    const session = await sayYes(t, a, token);
    await t.raw(`/api/portal/${token}/pay`, { method: "POST", headers: { "x-portal-session": session } });
    const now = Math.floor(Date.now() / 1000);
    const hook = (type: string, paymentStatus: string) => {
      const body = JSON.stringify({ id: `evt_${type}`, type, data: { object: { id: "cs_test_7", amount_total: 150000, payment_status: paymentStatus, metadata: { caseId: "bhatt-anish", token } } } });
      return t.raw("/api/stripe/webhook", { method: "POST", headers: { "stripe-signature": sign(body, WEBHOOK_SECRET, now) }, body });
    };

    expect((await hook("checkout.session.completed", "unpaid")).status).toBe(200);
    expect((await loadStore(t.env.DB, a.ws)).payments).toHaveLength(0);
    expect(anish(await a.check()).lead.stage).toBe("said_yes");

    expect((await hook("checkout.session.async_payment_failed", "unpaid")).status).toBe(200);
    expect((await loadStore(t.env.DB, a.ws)).payments).toHaveLength(0);

    expect((await hook("checkout.session.async_payment_succeeded", "paid")).status).toBe(200);
    const store = await loadStore(t.env.DB, a.ws);
    expect(store.payments).toHaveLength(1);
    expect(store.payments[0]).toMatchObject({ method: "stripe", amount: 1500 });
  });
});

describe("a payment the firm records", () => {
  it("shows as paid on the client's page, which then takes no second payment", async () => {
    const t = await setup();
    noNetwork();
    const a = browser(t);
    const token = await sendEmail(a);
    const session = await sayYes(t, a, token);
    expect((await a.req("/api/payments", { json: { caseId: "bhatt-anish", method: "waived" } })).status).toBe(200);
    const d = (await (await t.raw(`/api/portal/${token}/details`, { headers: { "x-portal-session": session } })).json()) as { paidAt: string | null };
    expect(d.paidAt).toBeTruthy();
    const pay = await t.raw(`/api/portal/${token}/pay`, { method: "POST", headers: { "x-portal-session": session } });
    expect(pay.status).toBe(200);
    expect((await a.check()).firm.payments.map((p) => p.method)).toEqual(["waived"]);
  });

  it("opens no card checkout once a check is recorded, even with Stripe keyed", async () => {
    const t = await setup({ STRIPE_SECRET_KEY: STRIPE_KEY, STRIPE_WEBHOOK_SECRET: WEBHOOK_SECRET });
    const f = noNetwork();
    const a = browser(t);
    const token = await sendEmail(a);
    const session = await sayYes(t, a, token);
    expect((await a.req("/api/payments", { json: { caseId: "bhatt-anish", method: "check", note: "Check 1042" } })).status).toBe(200);
    const pay = await t.raw(`/api/portal/${token}/pay`, { method: "POST", headers: { "x-portal-session": session } });
    expect(pay.status).toBe(200);
    expect((await pay.json()) as { checkoutUrl?: string }).not.toHaveProperty("checkoutUrl");
    expect(f).not.toHaveBeenCalled();
    expect((await a.check()).firm.payments).toHaveLength(1);
  });
});
