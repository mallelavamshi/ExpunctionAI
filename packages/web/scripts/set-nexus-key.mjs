// pnpm run set-nexus-key: asks for the Nexus key without showing it, checks it with the reading service
// (the list of models, a call that costs nothing), and stores it on the Worker only if the service accepts it.
// The stored key is a Worker secret: it stays through every deploy until someone changes or deletes it.
// pnpm run set-nexus-key --check: checks NEXUS_API_KEY from this shell instead, and stores nothing.
import { spawn } from "node:child_process";
import { SITE, liveReaderStatus } from "./site.mjs";

const MODELS = "https://api.fireworks.ai/inference/v1/models";

function askHidden(prompt) {
  return new Promise((resolve) => {
    process.stdout.write(prompt);
    const stdin = process.stdin;
    let value = "";
    const done = () => {
      stdin.off("data", onData);
      stdin.setRawMode?.(false);
      stdin.pause();
      process.stdout.write("\n");
      resolve(value.trim());
    };
    const onData = (chunk) => {
      for (const ch of chunk) {
        if (ch === "\r" || ch === "\n") return done();
        if (ch === "\u0003") process.exit(130);
        if (ch === "\u007f" || ch === "\b") {
          if (value) (value = value.slice(0, -1)), process.stdout.write("\b \b");
          continue;
        }
        value += ch;
        process.stdout.write("*");
      }
    };
    stdin.setRawMode?.(true);
    stdin.setEncoding("utf8");
    stdin.resume();
    stdin.on("data", onData);
  });
}

const checkOnly = process.argv.includes("--check");
const key = checkOnly ? (process.env.NEXUS_API_KEY ?? "").trim() : await askHidden("Paste the Nexus API key, then press Enter: ");
if (!key) {
  console.error(checkOnly ? "NEXUS_API_KEY isn't set in this shell." : "No key typed. Nothing was stored.");
  process.exit(1);
}

let status;
try {
  status = (await fetch(MODELS, { headers: { authorization: `Bearer ${key}` }, signal: AbortSignal.timeout(10_000) })).status;
} catch (e) {
  console.error(`Couldn't reach the reading service (${e.message}). Nothing was stored. Check the connection and try again.`);
  process.exit(1);
}
if (status === 401 || status === 403) {
  console.error(`The reading service refused this key (${status}). Nothing was stored. Copy the key again from Nexus and retry.`);
  process.exit(1);
}
if (status !== 200) {
  console.error(`The reading service answered ${status}. Nothing was stored. Try again in a minute.`);
  process.exit(1);
}
console.log(`The reading service accepts this key (${key.length} characters).`);
if (checkOnly) process.exit(0);

const put = spawn("pnpm", ["exec", "wrangler", "secret", "put", "NEXUS_API_KEY"], { shell: true, stdio: ["pipe", "inherit", "inherit"] });
put.stdin.end(key);
const code = await new Promise((r) => put.on("close", r));
if (code !== 0) {
  console.error("Storing the key on the Worker failed (see above).");
  process.exit(code ?? 1);
}
const live = await liveReaderStatus();
console.log(live.ready && !live.problem ? `Stored. ${SITE} reads files with this key.` : `Stored, but the site says: ${JSON.stringify(live)}`);
