/**
 * Load the sample firm into D1 and its documents into R2.
 *
 *   pnpm dev            runs this first (after `pnpm forms --if-missing`): seeds the local D1 and R2
 *                       once (again only when seed/ or the forms change)
 *   pnpm seed           seeds the local copies again, now
 *   pnpm seed:remote    seeds the Cloudflare account wrangler is logged in to
 *
 * Tables come from the migrations (wrangler d1 migrations apply). Only the sample firm's rows are
 * replaced, so visitors' workspaces survive a re-seed. Run from packages/web (the scripts do).
 */
import { spawn, spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { join, resolve } from "node:path";
import { pathToFileURL } from "node:url";
import { buildSeedSql, seedObjects, type SeedObject } from "./seed-data.ts";

const ROOT = resolve(import.meta.dirname, "..");
const WEB = join(ROOT, "packages", "web");
const SEED = join(ROOT, "seed");
const FIXTURES = join(ROOT, "fixtures");
const DATABASE = "expunction";
const BUCKET = "expunction-files";
const STATE = join(WEB, ".wrangler");

const remote = process.argv.includes("--remote");
const force = process.argv.includes("--force");

function wrangler(args: string[]): void {
  const r = spawnSync("pnpm", ["exec", "wrangler", ...args], { cwd: WEB, stdio: "inherit", shell: process.platform === "win32" });
  if (r.status !== 0) throw new Error(`wrangler ${args.slice(0, 3).join(" ")} failed`);
}

function wranglerAsync(args: string[]): Promise<void> {
  return new Promise((ok, fail) => {
    const p = spawn("pnpm", ["exec", "wrangler", ...args], { cwd: WEB, stdio: ["ignore", "ignore", "pipe"], shell: process.platform === "win32" });
    let err = "";
    p.stderr.on("data", (d) => (err += d));
    p.on("close", (code) => (code === 0 ? ok() : fail(new Error(`wrangler ${args.slice(0, 4).join(" ")} failed: ${err.slice(-300)}`))));
  });
}

const statements = await buildSeedSql(SEED);
// The court forms go up as forms/<id>.pdf with the case PDFs; the Worker fills them from R2.
const FORMS = join(ROOT, "forms", "ready");
if (!existsSync(join(FORMS, "index.json"))) throw new Error("forms/ready isn't built: run pnpm forms first (it needs forms/blank, or the network to download them).");
const objects = seedObjects(SEED, FIXTURES, FORMS);

const hash = createHash("sha256");
for (const s of statements) hash.update(s);
for (const o of objects) hash.update(o.key).update(o.file ? readFileSync(o.file) : o.body!);
const digest = hash.digest("hex");

if (remote) {
  console.log(`Seeding Cloudflare: ${statements.length} SQL statements, ${objects.length} files.`);
  wrangler(["d1", "migrations", "apply", DATABASE, "--remote"]);
  mkdirSync(STATE, { recursive: true });
  const sqlFile = join(STATE, "seed.sql");
  writeFileSync(sqlFile, statements.map((s) => `${s};`).join("\n"));
  wrangler(["d1", "execute", DATABASE, "--remote", "--yes", `--file=${sqlFile}`]);
  let done = 0;
  const queue = [...objects];
  const put = async (o: SeedObject) => {
    let file = o.file;
    if (!file) {
      file = join(STATE, "seed-" + o.key.replace(/[^\w.-]/g, "_"));
      writeFileSync(file, o.body!);
    }
    await wranglerAsync(["r2", "object", "put", `${BUCKET}/${o.key}`, `--file=${file}`, "--remote"]);
    if (++done % 25 === 0 || done === objects.length) console.log(`  ${done}/${objects.length} files`);
  };
  await Promise.all(Array.from({ length: 6 }, async () => {
    for (let o = queue.shift(); o; o = queue.shift()) await put(o);
  }));
  console.log("Seeded.");
} else {
  const marker = join(STATE, "seeded");
  if (!force && existsSync(marker) && readFileSync(marker, "utf8") === digest) {
    console.log("Local D1 and R2 already hold the sample firm.");
  } else {
    console.log(`Seeding local D1 and R2: ${statements.length} SQL statements, ${objects.length} files.`);
    wrangler(["d1", "migrations", "apply", DATABASE, "--local"]);
    // wrangler is installed in packages/web, not beside this script.
    const wranglerEntry = createRequire(join(WEB, "package.json")).resolve("wrangler");
    const { getPlatformProxy } = (await import(pathToFileURL(wranglerEntry).href)) as typeof import("wrangler");
    const proxy = await getPlatformProxy<{ DB: D1Like; FILES: R2PutLike }>({ configPath: join(WEB, "wrangler.jsonc"), persist: true });
    try {
      await proxy.env.DB.batch(statements.map((s) => proxy.env.DB.prepare(s)));
      for (const o of objects) await proxy.env.FILES.put(o.key, o.file ? readFileSync(o.file) : o.body!);
    } finally {
      await proxy.dispose();
    }
    mkdirSync(STATE, { recursive: true });
    writeFileSync(marker, digest);
    console.log("Seeded.");
  }
}

type D1Like = { prepare(sql: string): unknown; batch(stmts: unknown[]): Promise<unknown> };
type R2PutLike = { put(key: string, body: Uint8Array | string): Promise<unknown> };
