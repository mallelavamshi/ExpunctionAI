// The hosted site, and its answer to "does reading new files work?" (GET /api/public/reader-status).
export const SITE = "https://expunction-ai.m-vamshikrishna22.workers.dev";

/** Asks a few times, since a new version can take a few seconds to reach every location. */
export async function liveReaderStatus(tries = 5) {
  let last = { ready: false, problem: "unreachable" };
  for (let i = 0; i < tries; i++) {
    try {
      const res = await fetch(`${SITE}/api/public/reader-status`, { signal: AbortSignal.timeout(10_000) });
      if (res.ok) {
        last = await res.json();
        if (last.ready && !last.problem) return last;
      }
    } catch {
      // try again
    }
    await new Promise((r) => setTimeout(r, 3000));
  }
  return last;
}
