/**
 * The Cloudflare Worker: the API on fetch, and a daily clean-up that deletes workspaces nobody has
 * opened for a day. Minimal local types stand in for @cloudflare/workers-types.
 */
import { createApp } from "./api.ts";
import type { Env } from "./env.ts";
import { deleteStale } from "./repo.ts";

type WorkerExecutionContext = { waitUntil(promise: Promise<unknown>): void; passThroughOnException(): void; props: unknown };
type ScheduledEvent = { cron?: string; scheduledTime?: number };

const app = createApp();

export default {
  fetch(req: Request, env: Env, ctx: WorkerExecutionContext) {
    if (new URL(req.url).pathname.startsWith("/api/") || !env.ASSETS) return app.fetch(req, env, ctx);
    return env.ASSETS.fetch(req);
  },
  async scheduled(_event: ScheduledEvent, env: Env) {
    await deleteStale(env.DB, Date.now(), 24 * 3600_000);
  },
};
