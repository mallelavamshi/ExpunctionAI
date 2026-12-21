// pnpm run deploy: refuses to publish while the Worker has no Nexus key, publishes, then asks the live site
// whether the reading service accepts the key. Deploys never remove a Worker secret; this makes a missing or
// refused key loud instead of something a visitor finds first.
import { execSync } from "node:child_process";
import { readdirSync, rmSync } from "node:fs";
import { join } from "node:path";
import { SITE, liveReaderStatus } from "./site.mjs";

const run = (cmd) => execSync(cmd, { stdio: "inherit" });

const listed = execSync("pnpm exec wrangler secret list", { encoding: "utf8" });
const secrets = JSON.parse(listed.slice(listed.indexOf("[")));
if (!secrets.some((s) => s.name === "NEXUS_API_KEY")) {
  console.error("The Worker has no NEXUS_API_KEY, so the site couldn't read files. Run: pnpm run set-nexus-key");
  process.exit(1);
}

run("pnpm exec vite build");
// The Vite plugin copies .dev.vars (local keys) into the build for `vite preview`. Wrangler doesn't upload it,
// but it has no business next to a deploy either.
for (const f of readdirSync("dist", { recursive: true })) {
  if (/(^|[\\/])(\.dev\.vars|\.env)[^\\/]*$/.test(f)) rmSync(join("dist", f), { force: true });
}
run("pnpm exec wrangler deploy");

const live = await liveReaderStatus();
if (live.ready && !live.problem) console.log(`\nReading works on ${SITE}: the reading service accepts the key.`);
else {
  console.error(`\nDeployed, but reading new files won't work: ${JSON.stringify(live)}. Run: pnpm run set-nexus-key`);
  process.exit(1);
}
