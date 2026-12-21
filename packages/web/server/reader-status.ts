/**
 * Whether the reading service accepts this site's key. Asked through the list of models, a call that
 * costs nothing; the answer is kept for five minutes per key, and a read the service refuses marks the
 * key refused at once. A refused key switches reading off, so visitors don't spend reads that can't work.
 */

export type ReaderProblem = "no_key" | "key_refused" | "unreachable";
export type ReaderStatus = { ready: boolean; problem: ReaderProblem | null };

/** What a visitor sees when reading is off, on the Import screen and on a read that was refused. */
export const READING_OFF = "Reading new files is switched off on this site right now. Everything already read works as usual.";

const FRESH_MS = 5 * 60_000;
const ASK_TIMEOUT_MS = 5_000;
const known = new Map<string, { at: number; refused: boolean }>();
const modelsUrl = () => `${process.env.NEXUS_BASE_URL ?? "https://api.fireworks.ai/inference/v1"}/models`;

/** True once the service has refused this key. */
export function keyRefused(key: string): boolean {
  return known.get(key)?.refused === true;
}

/** A read came back 401 or 403: the service refused the key. */
export function isRefusal(e: unknown): boolean {
  return e instanceof Error && /^Nexus (401|403)\b/.test(e.message);
}

export function noteRefused(key: string): void {
  known.set(key, { at: Date.now(), refused: true });
}

export async function readerStatus(key: string | undefined): Promise<ReaderStatus> {
  if (!key) return { ready: false, problem: "no_key" };
  const k = known.get(key);
  if (!k || Date.now() - k.at >= FRESH_MS) {
    try {
      const res = await fetch(modelsUrl(), { headers: { authorization: `Bearer ${key}` }, signal: AbortSignal.timeout(ASK_TIMEOUT_MS) });
      if (res.status === 401 || res.status === 403) noteRefused(key);
      else if (res.ok) known.set(key, { at: Date.now(), refused: false });
      else return { ready: true, problem: "unreachable" };
    } catch {
      // A network blip says nothing about the key: reading stays on.
      return { ready: true, problem: "unreachable" };
    }
  }
  return keyRefused(key) ? { ready: false, problem: "key_refused" } : { ready: true, problem: null };
}
