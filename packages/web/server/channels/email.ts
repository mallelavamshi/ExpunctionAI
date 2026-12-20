/**
 * How an approved email reaches the client.
 * - Built in: the in-app mailbox. The outreach record is the delivery; nothing leaves the app.
 * - Resend: real email, used only when RESEND_API_KEY and EMAIL_FROM are both set.
 */
import type { Env } from "../env.ts";

export type OutgoingEmail = { to: string; subject: string; text: string };
export type EmailTransport = { name: "in_app" | "resend"; send(m: OutgoingEmail): Promise<{ id: string }> };

export function inAppTransport(): EmailTransport {
  return {
    name: "in_app",
    async send() {
      return { id: `inapp_${Date.now().toString(36)}${Math.random().toString(36).slice(2, 8)}` };
    },
  };
}

/** Resend's error message from a failed reply, or "" if it has none. */
async function replyMessage(res: Response): Promise<string> {
  const body = (await res.json().catch(() => null)) as { message?: unknown } | null;
  return typeof body?.message === "string" ? body.message.slice(0, 300) : "";
}

export function resendTransport(apiKey: string, from: string, fetchImpl: typeof fetch = (...a) => fetch(...a)): EmailTransport {
  return {
    name: "resend",
    async send({ to, subject, text }) {
      const res = await fetchImpl("https://api.resend.com/emails", {
        method: "POST",
        headers: { Authorization: `Bearer ${apiKey}`, "Content-Type": "application/json" },
        body: JSON.stringify({ from, to: [to], subject, text }),
      });
      if (!res.ok) {
        const msg = (await replyMessage(res)).replaceAll(apiKey, "[key]");
        throw new Error(`Resend answered ${res.status}${msg ? `: ${msg}` : ""}`);
      }
      const { id } = (await res.json()) as { id: string };
      return { id };
    },
  };
}

export function emailTransport(env: Env): EmailTransport {
  return env.RESEND_API_KEY && env.EMAIL_FROM ? resendTransport(env.RESEND_API_KEY, env.EMAIL_FROM) : inAppTransport();
}
