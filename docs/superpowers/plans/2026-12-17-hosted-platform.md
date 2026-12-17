# Hosted platform implementation plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Expunction AI runs on Cloudflare (Workers, D1, R2) with a landing page, a guided tour and a seeded firm. A judge, or someone with a fresh download, can work through the whole flow without anything breaking.

**Architecture:**
- The Hono API moves from `server/dev.ts` (Node, file store) to a Worker.
- Each request loads one visitor workspace from D1 into the existing in-memory `Store` shape, runs today's handler logic, and writes back only the rows that changed.
- PDFs and pre-rendered pages live in R2.
- The seeded firm is produced by the real reader and by driving the real API with an injected clock. It is committed under `seed/` and loaded into local or remote D1 and R2 by one script.

**Tech Stack:**
- Cloudflare Workers (`nodejs_compat`), D1, R2, Cron Triggers
- `@cloudflare/vite-plugin`, wrangler, Hono 5, React 19, Vite 8, vitest 5
- `node:sqlite` as a D1 stand-in in tests and seed scripts
- mupdf (Node only), Python (reportlab and PyMuPDF) for fixtures

**Spec:** `docs/superpowers/specs/2026-12-17-hosted-platform-design.md`. Mock-ups: `packages/web/mocks/landing.html` and `packages/web/mocks/tour.html`.

## Global Constraints

- All people, cause numbers and documents are fictional. Every PDF page carries the "FICTIONAL TEST DOCUMENT" footer. Social Security numbers use area 000.
- No reader output and no client fact is typed by hand. Seeded records come from running the app's own code.
- No AI call sends an Anthropic key. Every AI output passes its code check before anyone sees it. Eligibility is decided by code.
- No real email is sent and no card details are collected unless `RESEND_API_KEY` or `STRIPE_SECRET_KEY` is set. Neither is set anywhere in this plan.
- The word "demo" appears in no user-facing text. No button does nothing.
- Never print or commit API keys. Secrets go in Worker secrets or `.dev.vars`, and `.dev.vars` is git-ignored.
- Firm and lawyer names come from `FIRM` only. Before they are used, both are checked with a web search: no Texas law firm or lawyer by that name.
- Each finished task is committed to branch `feat/hosted-platform`, cut from `feat/case-reader`. Nothing is pushed until Vamshi says so.
- End each commit message with the attribution line given in the session.
- `pnpm -r test` and `pnpm -r typecheck` are green at the end of every task.
- Order if time runs short: Tasks 1–7 and 13, then 8, 9, 10, 11, 12.

## Review Focus

- **Two browsers at once.** A judge's drafts, payments and filings never appear in another browser's workspace (Task 5 test).
- **The client link opened on a phone.** It has no workspace cookie, so the portal must find its workspace by token (Task 5 test).
- **AI budget runs out mid-flow.** The button says why and when it resets, and a template keeps the flow going (Task 5 test).
- **Two tabs in one workspace act at once.** Row-level writes must not erase each other's changes, which whole-document writes would (Task 4 test).
- **A fresh download with no Cloudflare account and no Nexus key.** `pnpm dev` opens the seeded firm, and the AI buttons say a key is needed and where to put it (Task 6 test and Task 13 check).

---

### Task 1: Firm identity and sample-client generator

**Files:**
- Create: `fixtures/firm_clients.py` (one row per client), `fixtures/make_firm.py`
- Modify: `fixtures/make_fixtures.py` (add an `intake_pdf` helper), `fixtures/make_inbox.py` and `fixtures/make_hard.py` (add an intake sheet to each client), `packages/web/server/ai.ts` (`FIRM`)
- Output: `fixtures/cases/<id>/` (about 36 new clients), `fixtures/inbox/<id>/` (2 new), `fixtures/truth/<id>.json` for every new client

**Interfaces:**
- Produces: each client row has `id, name, dob, sex, race, dl, ssn, address, arrests[{date, agency, county, offense, level, outcome, outcome_date, cause, court, scanned: bool}], route, expected{status, remedy, eligibleOn, rule}`.
- Produces: `fixtures/truth/<id>.json` in the existing truth format, plus `expectedResult: {status, remedy, eligibleOn, rule}`.
- Produces: `FIRM = { name, lawyer, phone, city, barNumber }`, with names checked first.

- [ ] **Step 1:** Pick the firm and lawyer names and web-search each one. If a Texas firm or lawyer matches, pick again. Record the searches in the ledger.
- [ ] **Step 2:** Write `make_firm.py --check`. It asserts that two runs write identical bytes, that every page has the fictional footer, that every client has exactly one intake sheet, and that every SSN starts with `000-`. Run it: it fails, because `make_firm.py` does nothing yet.
- [ ] **Step 3:** Fill in `firm_clients.py`: 36 checked clients plus 2 unread ones.
  - Routes covered: acquittal, no charge filed (each wait tier), dismissed for a listed reason, limitations run, deferred adjudication (411.072, 411.0725), conviction (411.073), barred offense (411.074(b)), missing outcome document, a question of law.
  - At least 6 clients become eligible between 2026-12-20 and 2027-03-15.
  - About a third have a scanned page.
- [ ] **Step 4:** Implement `make_firm.py` and `intake_pdf`. The intake sheet is a typed one-page "Client intake" form with name, DOB, sex, race, driver's license, SSN and address at the time of each arrest. Add intake sheets to the 15 existing clients too.
- [ ] **Step 5:** Run `python fixtures/make_firm.py && python fixtures/make_firm.py --check`. Expected: PASS, with 51 client folders.
- [ ] **Step 6:** Commit: "Add the sample firm's clients and intake sheets".

### Task 2: Reader reads intake sheets; petitions fill their blanks

**Files:**
- Modify: `packages/reader/src/types.ts` (`DOC_TYPES` gets `"intake_sheet"`), `fields.ts`, `classify.ts`, `extract.ts`, `verify.ts`, `score.ts`
- Modify: `packages/web/server/petition.ts`, `packages/web/server/api.ts` (the "ready" rule and the `attest` route)
- Create: `packages/web/server/identity.ts`, `packages/web/server/directory.ts`
- Test: `packages/reader/test/fields.test.ts`, `verify.test.ts`, `score.test.ts`; `packages/web/test/petition.test.ts`

**Interfaces:**
- Produces: fields `sex`, `race`, `dl_number`, `ssn`, `address_at_arrest` on `intake_sheet`.
- Produces: `identityFrom(facts: KeyedFact[], confirmations): Identity`, where `Identity = Record<"sex"|"race"|"dlNumber"|"ssn"|"address", string | null>`. Only trusted facts count: verified, or confirmed by the lawyer.
- Produces: `type Directory = { barNumber: string; agencies: Record<string, { mail: string; email: string; source: string }> }` and `agencyKey(name: string): string`.
- Produces: `draftPetition(input: PetitionInput & { identity: Identity; directory: Directory }): string`.
- Produces: `blanksBlockingReady(text: string): string[]`. It ignores `CLERK_BLANKS = ["assigned by the district clerk", "court number, assigned at filing"]`.
- Produces: `POST /api/petitions/:id/attest`. It replaces `[lawyer to confirm against the client's full criminal history]` with "Counsel has reviewed Petitioner's criminal history as reported by the Texas Department of Public Safety."

- [ ] **Step 1: Failing tests.**
  - `fields.test`: `FIELDS_BY_TYPE.intake_sheet` lists the 5 fields.
  - `verify.test`: `valueSupported("ssn", "000-41-2290", "SSN: 000-41-2290")` is true. `valueSupported("sex", "female", "Sex: F")` is true.
  - `score.test`: `sameValue("sex","F","female")`.
  - `petition.test`:
    - A draft with a full identity and directory has no blanks except the clerk blanks.
    - `blanksBlockingReady` of that draft is `[]`.
    - With `identity.ssn = null`, it lists "client to provide".
    - Screens show only the SSN's last 4 digits: `maskId("000-41-2290") === "•••-••-2290"`.
- [ ] **Step 2:** Run `pnpm -r test`. Expected: the new tests FAIL.
- [ ] **Step 3:** Implement.
  - The classify prompt gets one line describing an intake sheet.
  - The extract prompt for `intake_sheet` asks for the 5 fields with quotes.
  - `petition.ts` fills from `identity` and `directory`.
  - Rename the `[number] JUDICIAL DISTRICT` blank to `[court number, assigned at filing]`.
  - Use `blanksBlockingReady` in the `/status` route.
  - The directory is seeded in Task 7. Agency addresses are taken from each agency's official site, with the URL in `source`.
- [ ] **Step 4:** Run `pnpm -r test` and `pnpm -r typecheck`. Expected: PASS.
- [ ] **Step 5:** Commit: "Read intake sheets and fill petition blanks from them".

### Task 3: Read the firm and prepare pages for import

**Files:**
- Create: `packages/reader/src/pages.ts` (`preparePages`, `loadPreparedPages`), `packages/reader/src/pages-cli.ts` (`pnpm pages <folder> <outDir>`), `packages/reader/test/pages.test.ts`
- Modify: `packages/reader/src/read-case.ts`. Split out `readPages(caseId, pages, opts)`; `readCase(folder)` becomes `loadPdf` plus `readPages`.
- Output: `seed/cases/<id>.json` (checked clients), `seed/pages/<id>/manifest.json` plus `p<file>-<n>.png` (unread clients)

**Interfaces:**
- Produces: `readPages(caseId: string, pages: PageInput[], opts?): Promise<CaseResult>`. It has no `node:` imports, so it runs on Workers.
- Produces: `type PageManifest = { caseId: string; files: string[]; pages: (Omit<PageInput, "png"> & { png?: string })[] }`, where `png` names the image file.
- Produces: `loadPreparedPages(m: PageManifest, getPng: (name: string) => Promise<Uint8Array>): Promise<PageInput[]>`.

- [ ] **Step 1: Failing test.** In `pages.test`: for `fixtures/inbox/bell-marcus`, `loadPreparedPages(preparePages(folder))` deep-equals `files.flatMap(loadPdf)`, PNG bytes included.
- [ ] **Step 2:** Run `pnpm --filter @expunction/reader test`. Expected: FAIL.
- [ ] **Step 3:** Implement `pages.ts`, `pages-cli.ts` and the `readPages` split. `pngDataUrl` keeps using `Buffer`, which `nodejs_compat` provides.
- [ ] **Step 4:** Run the tests. Expected: PASS.
- [ ] **Step 5: Read.** Run `pnpm read` over every checked client, then `pnpm score`.
  - Expected: every new client's best result matches its `expectedResult`.
  - On a mismatch, follow the spec's misread policy: fix the reader (with a test) or fix the document, never re-run until it happens to pass. If a client still fails after half a day, it leaves the mix, with a ledger note.
  - Copy `out/<id>.json` to `seed/cases/`.
- [ ] **Step 6:** Run `pnpm pages fixtures/inbox/<id> seed/pages/<id>` for each unread client.
- [ ] **Step 7:** Commit: "Read the sample firm; prepare pages of unread clients".

### Task 4: D1 data layer

**Files:**
- Create: `packages/web/migrations/0001_init.sql`, `packages/web/server/db.ts`, `packages/web/server/sqlite-d1.ts`, `packages/web/server/repo.ts`, `packages/web/test/repo.test.ts`

**Interfaces:**
- Produces, in `db.ts`: `type Db` is the subset of `D1Database` used here: `prepare(sql).bind(...).run()`, `.all()`, `.first()`, and `batch(stmts)`.
- Produces, in `sqlite-d1.ts`: `openSqliteD1(file: string | ":memory:"): Db`, which applies every file in `migrations/` in order.
- Tables (each has `workspace_id TEXT`, `id TEXT`, `json TEXT`, primary key `(workspace_id, id)`):
  - `outreach`, `messages`, `portals`, `explanations`, `payments`, `petitions`, `ai_events`, `imports`, `confirmations` (id = caseId)
  - `cases(workspace_id, id, source, read_at, json)`
  - `portals` also has a unique `token`
  - `workspaces(id, created_at, last_seen)`
  - `usage(workspace_id, day, kind, count)`
  - `directory(id, json)`
- Produces, in `repo.ts`:
  - `BASE = "base"`
  - `ensureWorkspace(db, id?: string): Promise<{ id: string; created: boolean }>`, which copies `BASE` when it creates one
  - `resetWorkspace(db, id)`
  - `loadStore(db, ws): Promise<Store>`
  - `saveStore(db, ws, before: Store, after: Store): Promise<number>`, which returns the number of rows written
  - `listCases(db, ws): Promise<CaseResult[]>`, covering `BASE` plus `ws`
  - `putCase(db, ws, result, source)`
  - `deleteStale(db, nowMs, maxAgeMs): Promise<number>`

- [ ] **Step 1: Failing tests** in `repo.test.ts`, using `openSqliteD1(":memory:")`:
  - Round trip: `saveStore(empty → store)` then `loadStore` deep-equals `store`.
  - Changing one outreach record writes exactly 1 row.
  - Two saves from the same `before`, each changing a different record, keep both changes.
  - `ensureWorkspace(undefined)` copies every base row, and edits in the copy leave base unchanged.
  - `deleteStale` removes old workspaces and their rows, and never touches `base`.
- [ ] **Step 2:** Run `pnpm --filter @expunction/web test repo`. Expected: FAIL.
- [ ] **Step 3:** Implement. `node:sqlite` `DatabaseSync` sits behind the `Db` interface. Diffs compare `JSON.stringify` per record id.
- [ ] **Step 4:** Run the tests. Expected: PASS.
- [ ] **Step 5:** Commit: "Store each workspace's records in D1".

### Task 5: API on Workers

**Files:**
- Create: `packages/web/server/worker.ts` (`export default { fetch, scheduled }`), `packages/web/server/clock.ts`, `packages/web/server/limits.ts`, `packages/web/test/api.test.ts`
- Modify: `packages/web/server/api.ts`, `store.ts` (drop `node:fs`; keep the types, `newId`, and `now` through the clock), `ai.ts` (read the key from env)

**Interfaces:**
- Consumes: Task 4's `repo.ts`; Task 3's `readPages` and `loadPreparedPages`; Task 2's petition functions.
- Produces: `type Env = { DB: Db; FILES: R2Like; NEXUS_API_KEY?: string; SEED_MODE?: string; HOSTED?: string }`, where `R2Like = { get(key): Promise<{ arrayBuffer(): Promise<ArrayBuffer> } | null>; put(key, body) }`.
- Produces: `createApp(): Hono<{ Bindings: Env; Variables: { ws: string; store: Store; clock: Clock } }>`.
- Middleware on `/api/*` (except `/api/public/*` and `/api/portal/*`): reads cookie `xws`, calls `ensureWorkspace`, sets the cookie (`HttpOnly; SameSite=Lax; Path=/; Max-Age=86400`), loads the store, and after the handler calls `saveStore`.
- Produces, in `clock.ts`: `type Clock = { now(): string; today(): Day }`. Header `x-seed-clock: <ISO>` is honoured only when `env.SEED_MODE === "1"`.
- Produces, in `limits.ts`: `takeAi(db, ws, kind: "import"|"draft", day): Promise<{ ok: true } | { ok: false; message: string }>`. The limits are 3 imports and 20 drafts per workspace per day, and 400 calls in total per day.
- Produces routes:
  - `GET /api/public/stats` (base firm numbers for the landing page; creates no workspace)
  - `POST /api/workspace/reset`
  - Imports read `pages/<id>/manifest.json` from R2 and run in `executionCtx.waitUntil`, writing progress to the `imports` row.
  - `GET /api/files/:caseId/:file` streams `pdf/<caseId>/<file>` from R2, only for files the reader read for a case in this workspace.
  - Portal routes look up the workspace by `token`.
- Produces: `CheckResponse.firm` gains `hosted: boolean`, `limits: { importsLeft, draftsLeft }`, `directory`.

- [ ] **Step 1: Failing tests** in `api.test.ts`. They use `createApp().request(url, init, env)`, with env from `openSqliteD1` and a map-backed R2, both seeded with 3 cases.
  - The first request sets `xws`. A second cookie-less request gets a different workspace. An outreach drafted in one doesn't appear in the other.
  - `/api/check` returns the base cases.
  - A portal opened with no cookie, using its token, returns the first name.
  - After the 20th draft, the next draft returns status 429 with a message naming the reset time.
  - `x-seed-clock` is ignored without `SEED_MODE`.
  - `/api/files` refuses a file not in the case.
  - `scheduled()` deletes stale workspaces.
  - Without `NEXUS_API_KEY`, an outreach draft returns the template with source `"template"`.
- [ ] **Step 2:** Run `pnpm --filter @expunction/web test api`. Expected: FAIL.
- [ ] **Step 3:** Implement.
  - Handlers keep their logic but read `c.var.store` and `c.var.clock` instead of `load()` and `today()`.
  - Move the existing web tests that imported `node:fs` paths onto the new env helper.
- [ ] **Step 4:** Run `pnpm -r test` and `pnpm -r typecheck`. Expected: PASS.
- [ ] **Step 5:** Commit: "Run the API as a Worker on D1 and R2".

### Task 6: Tooling: one Worker for dev and deploy, and seeding

**Files:**
- Create: `packages/web/wrangler.jsonc`, `packages/web/app/index.html` (dashboard entry), `scripts/seed.ts`, `packages/web/test/seed.test.ts`, `.dev.vars.example`
- Modify: `packages/web/vite.config.ts` (`@cloudflare/vite-plugin`; inputs `index.html` and `app/index.html`), `packages/web/package.json`, root `package.json`, `.gitignore` (`.dev.vars`, `.wrangler/`), `packages/web/src/App.tsx` (portal link `/app/#/portal/<token>`)
- Delete: `packages/web/server/dev.ts`, `@hono/node-server`

**Interfaces:**
- `wrangler.jsonc`:
  - `main: server/worker.ts`
  - `compatibility_flags: ["nodejs_compat"]`
  - D1 binding `DB` (`database_name: expunction`)
  - R2 binding `FILES` (`bucket_name: expunction-files`)
  - `assets.not_found_handling: "404-page"`
  - `triggers.crons: ["17 4 * * *"]`
  - `vars.HOSTED: "1"`
- Produces: `buildSeedSql(seedDir: string): string[]`. It returns migrations, then base workspace rows from `seed/cases` and `seed/firm.json`, then directory rows, as SQL statements with quotes escaped.
- Produces: `seedObjects(seedDir): { key, file }[]`, covering `pdf/<id>/<file>` from `fixtures/`, and `pages/…` from `seed/pages`.
- Root scripts:
  - `pnpm dev` runs `pnpm --filter @expunction/web dev`, with a `predev` that seeds the local D1 and R2 once (`wrangler d1 execute --local`, `wrangler r2 object put --local`).
  - `pnpm seed:remote` and `pnpm deploy`.

- [ ] **Step 1: Failing test** in `seed.test`. `buildSeedSql` applied to `openSqliteD1(":memory:")` loads every case in `seed/cases`. A name containing `'` round-trips.
- [ ] **Step 2:** Run it. Expected: FAIL.
- [ ] **Step 3:** Implement `seed.ts`, the wrangler config, the Vite plugin and the scripts.
- [ ] **Step 4:** Run `pnpm -r test`. Then in a scratch clone: `pnpm install && pnpm dev`. Expected: `/` serves the landing placeholder, `/app` shows the seeded firm, and Import says a Nexus key is needed in `.dev.vars`.
- [ ] **Step 5:** Commit: "Run locally and deploy through wrangler; seed D1 and R2".

### Task 7: The firm's history

**Files:**
- Create: `seed/story.json`, `scripts/story.ts`, `packages/web/test/story.test.ts`, `seed/directory.json`
- Output: `seed/firm.json`

**Interfaces:**
- Produces: `type Story = { clientId: string; steps: { at: string; do: "draft"|"edit"|"send"|"open"|"verify"|"yes"|"pay"|"petition"|"review"|"attest"|"ready"|"filed"|"hearing"|"granted"|"denied"; data?: Record<string,string> }[] }[]`.
- Produces: `validateStory(story, judgments: Record<string, CaseJudgment>): string[]`. It returns problems:
  - dates out of order
  - a petition step before the client is eligible
  - contact before eligible or waiting
  - a stage skipped
- `scripts/story.ts`:
  - Builds env with `openSqliteD1` and an R2 backed by files, with `SEED_MODE=1` and `NEXUS_API_KEY` from the environment.
  - Drives `createApp().request` step by step with `x-seed-clock`, in workspace `base`.
  - Dumps the base rows to `seed/firm.json`.

- [ ] **Step 1: Failing test.** `validateStory` flags a petition dated before eligibility and accepts the committed `seed/story.json`.
- [ ] **Step 2:** Run it. Expected: FAIL.
- [ ] **Step 3:** Write `story.json`, dated 2026-03-02 to 2026-12-16.
  - The eligible-now clients spread over: granted 4, denied 1, hearing set 2, filed 3, ready 1, petition drafted 2, paid 1, said yes 1, verified 1, opened 1, emailed 2, drafted 1. Two are never contacted.
  - Two waiting clients have been emailed.
  - Seeded confirmations accept a scanned value only if it matches the truth.
- [ ] **Step 4:** Implement `validateStory` and `story.ts`. Run `pnpm story`, which makes real Nexus Auto calls. Expected: `seed/firm.json` is written, and the funnel on Home shows every stage.
- [ ] **Step 5:** Commit: "Seed the sample firm's history from its own flows".

### Task 8: Landing page

**Files:**
- Create: `packages/web/index.html`, `packages/web/src/landing/Landing.tsx`, `src/landing/landing.css`, `src/landing/main.tsx`, `packages/web/test/landing.test.tsx`
- Modify: `packages/web/package.json` (`@fontsource/schibsted-grotesk`, `@fontsource-variable/inter`, `@fontsource-variable/source-serif-4`), `src/main.tsx` (import Inter)

**Interfaces:**
- Consumes: `GET /api/public/stats` returns `{ clients, eligibleNow, eligibleSoon, unread, models: {model, calls}[], medianImportSeconds, firm }`.
- Produces: `<Landing stats={Stats | null} />`.

- [ ] **Step 1: Failing test** in `landing.test`. `renderToStaticMarkup(<Landing stats={…}/>)` contains the stats' counts, "Open the dashboard" linking to `/app/`, and no "demo".
- [ ] **Step 2:** Run it. Expected: FAIL.
- [ ] **Step 3:** Build it from `mocks/landing.html`. The hero order is Bell's acquittal, and the numbers come from `stats` (while loading, the sentence shows without numbers).
- [ ] **Step 4:** Run the tests. Screenshot at 1440 wide and at a 390 mobile viewport in the Browser pane.
- [ ] **Step 5:** Commit: "Add the landing page".

### Task 9: Guided tour

**Files:**
- Create: `packages/web/src/tour/Tour.tsx`, `src/tour/steps.ts`, `src/tour/tour.css`, `packages/web/test/tour.test.ts`
- Modify: `src/ui.tsx` (Tour button in `Top`; `data-tour` attributes), pages that hold tour targets, `src/App.tsx` (pop-up on each load of `/app`)

**Interfaces:**
- Produces: `type TourStep = { id: string; route: string; target: string; title: string; body: string }` and `STEPS: TourStep[]` (10 steps, in the spec's order).
- Produces: `tourReducer(state: { open: boolean; i: number }, a: "start"|"next"|"back"|"skip"|"close")`.

- [ ] **Step 1: Failing tests** in `tour.test`:
  - `next` stops at the last step and closes after it.
  - `back` stops at 0.
  - `skip` closes.
  - Every step's `route` parses with `parseRoute`.
  - Every `target` appears as a `data-tour` value in `src/`.
- [ ] **Step 2:** Run it. Expected: FAIL.
- [ ] **Step 3:** Implement from `mocks/tour.html`.
  - A coral outline around the target, with a card beside it.
  - Back, Next and Skip; Escape skips; arrow keys move.
  - Focus moves to the card.
- [ ] **Step 4:** Run the tests. Walk the tour in the Browser pane.
- [ ] **Step 5:** Commit: "Add the guided tour".

### Task 10: Look-ahead and workspace controls

**Files:**
- Modify: `src/lib.ts`, `src/ui.tsx` (banner, Reset workspace, the hosted note), and the pages with actions (Outreach, Petitions, Court, CasePage, Import)
- Test: `packages/web/test/lookahead.test.tsx`

**Interfaces:**
- Produces: `lookingAhead(asOf: string, today: string): boolean` and `<PausedReason />`.

- [ ] **Step 1: Failing tests.** `lookingAhead("2026-12-24","2026-12-17")` is true. The Outreach draft button renders disabled with the reason when looking ahead.
- [ ] **Step 2:** Run them. Expected: FAIL.
- [ ] **Step 3:** Implement.
  - Banner text: "Looking ahead to Dec 24. Actions are paused. Back to today."
  - Reset workspace calls `/api/workspace/reset` and re-checks.
  - The note "Sample firm. Your changes are private to this browser and reset after 24 hours." shows when `firm.hosted`.
- [ ] **Step 4:** Run the tests. Expected: PASS.
- [ ] **Step 5:** Commit: "Look ahead without acting; reset a workspace".

### Task 11: Built-in channels, Integrations and the firm directory

**Files:**
- Create: `src/pages/Mailbox.tsx` (client mailbox), `src/pages/FirmSettings.tsx` (directory and bar number), `packages/web/test/no-demo.test.ts`
- Modify: `src/pages/Integrations.tsx`, `Home.tsx` (firm line from `data.firm.firm`), `Inbox.tsx`, `Outreach.tsx`, `Payments.tsx`, `Portal.tsx`, `Reports.tsx`, `Leads.tsx`, `src/nav.ts` (Mailbox under Clients; Firm settings under Firm), `server/api.ts` (client address `first.last@client-mail.test`; payment method `"in_app"`), `server/store.ts` (`Payment.method`)

**Interfaces:**
- Produces: route `#/mailbox/:caseId?`. It lists each client's emails as received, and the private link opens the portal.
- Produces: `PUT /api/directory`, the lawyer editing the firm directory.

- [ ] **Step 1: Failing test** in `no-demo.test`: no file in `src/` has `/\bdemo\b/i` in JSX text or string literals. `nav.test`: Mailbox and Firm settings sit in exactly one section each.
- [ ] **Step 2:** Run it. Expected: FAIL.
- [ ] **Step 3:** Implement.
  - The Integrations cards are the spec's list: built-in channels, and the real provider each would connect to.
  - Remove the Connect buttons that do nothing.
  - The portal checkout shows the fee and "Pay $1,500", and records `"in_app"`.
- [ ] **Step 4:** Run `pnpm -r test`. Expected: PASS.
- [ ] **Step 5:** Commit: "Built-in mailbox and checkout; honest Integrations".

### Task 12: Resend and Stripe adapters

**Files:**
- Create: `server/channels/email.ts`, `server/channels/payments.ts`, `packages/web/test/channels.test.ts`

**Interfaces:**
- Produces: `type EmailTransport = { send(m: { to; subject; text }): Promise<{ id: string }> }`, plus `inAppTransport(store)` and `resendTransport(apiKey, from)`.
- Produces: `stripeCheckout(secret).createSession({ amount, caseId, successUrl, cancelUrl })` and `verifyStripeSignature(payload, header, secret, toleranceSec = 300): Promise<boolean>`, using `crypto.subtle` HMAC-SHA256.
- `api.ts` picks the transport and checkout from env. Neither key is set anywhere in this plan.

- [ ] **Step 1: Failing tests.**
  - `resendTransport` posts the right JSON to `https://api.resend.com/emails`, using a stubbed `fetch`.
  - `verifyStripeSignature` accepts a header signed in the test with a known secret, and rejects one that was tampered with or is stale.
- [ ] **Step 2:** Run them. Expected: FAIL.
- [ ] **Step 3:** Implement.
- [ ] **Step 4:** Run the tests. Expected: PASS.
- [ ] **Step 5:** Commit: "Add Resend and Stripe adapters, off unless keyed".

### Task 13: Deploy and walk it as a judge

**Files:** Modify `README.md` (a "Try it" section with the hosted link and `pnpm install && pnpm dev`, new screenshots, teal not lavender).

- [ ] **Step 1:** Vamshi signs in with `wrangler login` and turns on Workers Paid.
- [ ] **Step 2:** Run `wrangler d1 create expunction` and `wrangler r2 bucket create expunction-files`, and put the ids in `wrangler.jsonc`.
- [ ] **Step 3:** Run `wrangler secret put NEXUS_API_KEY`. The value is typed by Vamshi or piped from his environment, never printed.
- [ ] **Step 4:** Run `pnpm seed:remote && pnpm deploy`.
- [ ] **Step 5: Judge walk-through** in the Browser pane on the `workers.dev` URL, in two separate browser tabs:
  - landing → dashboard → tour → import a client → outreach → mailbox → portal (from a second, cookie-less tab) → checkout → petition → attest → ready → filed → granted
  - Expected: Home moves accordingly, the other tab is unaffected, and the AI log shows the calls.
- [ ] **Step 6:** Fresh-clone check: clone to scratch, then `pnpm install && pnpm dev`, with no key. Expected: the seeded firm, and Import explains the key.
- [ ] **Step 7:** Update the README. Commit: "Document the hosted platform".
