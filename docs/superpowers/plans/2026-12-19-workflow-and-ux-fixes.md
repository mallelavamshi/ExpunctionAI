# Workflow and UX fixes Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Enforce the pipeline (eligible → outreach → yes → payment → draft), give petitions real stages, schedule clients who qualify later, take AI branding out of the product, and turn walls of open cards into lists.

**Architecture:** Rules live on the server (Hono routes in `packages/web/server/api.ts`), so no UI path can skip a stage. Lists are worked out from today's date on each `/api/check`, so stages "move by themselves" without scheduled jobs. The UI gets one shared list-row pattern reused by Outreach, Petitions, Leads and the case page.

**Tech Stack:** TypeScript, Hono, React 19, Vite, vitest, D1 (sqlite in tests), pdf-lib.

**Spec:** `docs/superpowers/specs/2026-12-19-workflow-and-ux-fixes-design.md`

## Global Constraints

- No petition record without a payment for that client (method `in_app_checkout`, `stripe`, `check`, `cash` or `waived`) and a finding eligible today.
- Clients whose best result is `waiting` are never emailed a first email; they are listed as Scheduled with their date.
- No "Nexus", model name, "open models", "AI steps" or AI activity page in `src/` (landing included). README and video keep the story.
- No word "demo" in user-facing text; no button that does nothing.
- `src/` never imports `server/forms/data.ts` (guard test in `api.test.ts`).
- Stored status names stay `draft`/`ready`; labels are "In progress"/"Approved".
- Demo data fictional; outreach never really sends; no card details.
- Commit locally on `feat/hosted-platform`; never push without Vamshi's yes.
- Every commit message ends with `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>`.
- Test command for the web package: `pnpm --filter @expunction/web test` (vitest) and `pnpm --filter @expunction/web exec tsc --noEmit`.

## Review Focus

1. A workspace saved before this change holds petitions for unpaid clients: Leads, Petitions and the case page must still render them (stage `drafting`/court), never crash, and offer no new draft for other unpaid clients.
2. Bulk send with a mix of eligible, waiting and already-emailed clients, or a double click: only eligible unsent clients get exactly one email; the rest come back named with the reason.
3. The firm edits its email template to include a cause number or drop the portal link: sending (single or bulk) is refused, naming the failed check.
4. An approved petition: field edits and the criminal-history check are refused until "Reopen"; after Reopen they work again and approval needs the checklist again.
5. A client who paid while `waiting` (portal sent before this change): they show in "To draft" with "qualifies on <date>" and "Start drafting" stays off until that day.

---

### Task 1: Pipeline rules on the server

**Files:**
- Modify: `packages/web/server/api.ts` (Stage, stageOf, POST /api/petitions, outreach draft/send, new POST /api/payments)
- Modify: `packages/web/server/store.ts` (`Payment.method` adds `"check" | "cash" | "waived"`)
- Create: `packages/web/test/workflow.test.ts`
- Modify: `packages/web/test/forms-api.test.ts`, `packages/web/test/api.test.ts`, `packages/web/test/channels.test.ts` (record a waiver before drafting where they draft)

**Interfaces:**
- Produces: `type Stage = "new" | "drafted" | "contacted" | "opened" | "verified" | "said_yes" | "paid" | "drafting" | "filed" | "hearing_set" | "granted" | "denied"` (`petition` removed; `drafting` = a petition in `draft` or `ready`).
- Produces: `POST /api/payments` body `{ caseId: string; method: "check" | "cash" | "waived"; note?: string }` → `200 Payment`; `409` if already paid or nothing eligible/waiting to offer; amount `FLAT_FEE` or `0` for `waived`. Posts an Inbox message `Payment from <first>: $<amount>` or `<first>: fee waived`.
- Produces: error copy `"Draft a petition only after the client has paid or you've recorded a waiver."` (409) and `"Scheduled: <first> qualifies on <Month D, YYYY>."` (409).

- [ ] **Step 1: Write the failing tests** in `test/workflow.test.ts` (copy `setup`/`browser` from `api.test.ts` into a shared `test/helpers.ts` first and import it from both):

```ts
it("refuses a petition for a client who hasn't paid", async () => {
  const r = await a.req("/api/petitions", { json: { caseId: "bhatt-anish", chargeId: CHARGE, remedy: REMEDY } });
  expect(r.status).toBe(409);
  expect((await r.json()).error).toMatch(/paid or you've recorded a waiver/);
});
it("drafts once a waiver is recorded, and the lead is drafting", async () => {
  expect((await a.req("/api/payments", { json: { caseId: "bhatt-anish", method: "waived" } })).status).toBe(200);
  expect((await a.req("/api/petitions", { json: { caseId: "bhatt-anish", chargeId: CHARGE, remedy: REMEDY } })).status).toBe(200);
  const lead = (await a.check()).cases.find((c) => c.caseId === "bhatt-anish")!.lead;
  expect(lead.stage).toBe("drafting");
  expect(lead.payment!.amount).toBe(0);
});
it("records a payment once", async () => {
  await a.req("/api/payments", { json: { caseId: "bhatt-anish", method: "check" } });
  expect((await a.req("/api/payments", { json: { caseId: "bhatt-anish", method: "cash" } })).status).toBe(409);
});
it("won't email a client who qualifies later", async () => {
  const r = await a.req("/api/outreach/pacheco-veronica/draft", { method: "POST" });
  expect(r.status).toBe(409);
  expect((await r.json()).error).toMatch(/^Scheduled: .* qualifies on /);
});
```
`CHARGE`/`REMEDY` come from bhatt-anish's `judgment.best` read via `a.check()` in `beforeEach`. Before writing the waiting test, confirm pacheco-veronica's `eligibleOn` is after today; if it isn't, pick a seed case that is.

- [ ] **Step 2: Run** `pnpm --filter @expunction/web exec vitest run test/workflow.test.ts`. Expected: all four FAIL. The first gets 200, the waiver gets 404, the waiting draft gets 200.
- [ ] **Step 3: Implement it.** Add the payment check in `POST /api/petitions` after the eligibility check. Add the `waiting` check in `outreach draft` and `send`. Add `POST /api/payments`, guarded by `offer(judgment)` and no existing payment. Return `drafting` from `stageOf` for draft and ready petitions. Fix every other `"petition"` stage reference (`grep -rn '"petition"' src server`).
- [ ] **Step 4: Fix the existing tests.** Each test that drafts a petition records a waiver first, through a `waive(b, caseId)` helper in `test/helpers.ts`. Run the whole web suite. Expected: PASS, with 0 type errors.
- [ ] **Step 5: Commit** with the message "Draft petitions only after payment or a waiver, and schedule clients who qualify later".

### Task 2: The sample firm follows the rules

**Files:**
- Modify: `scripts/story-check.ts` (`validateStory`)
- Modify: `seed/story.json` (cantu-alexis and raman-priya: drop the draft/send/portal steps)
- Modify: `packages/web/test/story.test.ts`

**Interfaces:**
- Consumes: Task 1's rules.
- Produces: `validateStory` reports `"<id>: emailed on <day> but qualifies on <date>"` when the client's best result on that send day is `waiting`. It also reports `"<id>: petition before payment"`.

- [ ] **Step 1: Write the failing test.** In `story.test.ts`, a story where a client who is `waiting` on the send day has a `send` step should produce that problem, and the real `seed/story.json` should produce none.
- [ ] **Step 2: Run** `vitest run test/story.test.ts`. Expected: the new test FAILS.
- [ ] **Step 3: Implement it.** Judge each client on the day of its `send` step, the same way `judgmentsForStory` does but with that step's date. Then edit story.json.
- [ ] **Step 4: Run** the story test and `pnpm story --no-ai` written to a scratch file. Never overwrite `seed/firm.json` with `--no-ai`: add a `--out <path>` flag and use it. Expected: the story replays with no error.
- [ ] **Step 5: Commit.**

### Task 3: Outreach templates, bulk send and reminders (server)

**Files:**
- Modify: `packages/web/server/store.ts` (`Store.settings: { template: { first: Draft; reminder: Draft; approvedAt?: string } }`, `Outreach.reminders?: { at: string }[]`)
- Modify: `packages/web/server/repo.ts` (singleton kind `settings`, like `directory`)
- Modify: `packages/web/server/api.ts` (template routes, `/draft` from the template, bulk `/api/outreach/send`)
- Modify: `packages/web/server/ai.ts` (default template text; `draftOutreach` is no longer called by routes)
- Test: `packages/web/test/outreach.test.ts`

**Interfaces:**
- Produces: `GET /api/outreach/template` returns `{ first: Draft; reminder: Draft; checks: { first: Check[]; reminder: Check[] } }`. `PUT /api/outreach/template` takes `{ first?: Draft; reminder?: Draft }`. Templates use `{{first_name}}` and `{{portal_link}}`; checks run with first name "Alex" and no case facts.
- Produces: `POST /api/outreach/send` takes `{ caseIds: string[]; kind: "first" | "reminder" }` and returns `{ results: { caseId: string; ok: boolean; error?: string }[] }`. A first email reaches only eligible clients who have no email yet. A reminder reaches only clients who were emailed and haven't said yes, with fewer than 2 reminders, and reuses their portal token.
- Produces: `followUpDue(lead, today): boolean`. True when emailed 5+ days ago and not opened, or opened 7+ days ago with no yes, and fewer than 2 reminders. It lives in `src/lib.ts` so the page and the server agree. It has no server imports.

- [ ] **Step 1: Write the failing tests.**
  - A bulk first email reaches bhatt and skips pacheco ("Scheduled…") and grissom ("Nothing to offer").
  - A second bulk send skips bhatt with "Already emailed".
  - A template whose body holds the cause number fails `no_case_details`, and sending is refused with "The email template fails a check".
  - A reminder reuses the same portal link and is refused after two reminders.
  - `followUpDue` holds for the day boundaries 4, 5, 6 and 8.
  - `/draft` makes no Nexus call (`stubNexus` call count stays 0).
- [ ] **Step 2: Run** `vitest run test/outreach.test.ts`. Expected: FAIL.
- [ ] **Step 3: Implement.** Bulk send runs the single-send code in a loop, so the double-send guard is the same `sentAt` check.
- [ ] **Step 4: Run** the full web suite. Update any test that expected `source: "ai"` on outreach. Expected: PASS.
- [ ] **Step 5: Commit.**

### Task 4: Take AI and Nexus out of the product

**Files:**
- Delete: `packages/web/src/pages/AiActivity.tsx`. Remove its route in `App.tsx` and its nav item in `src/nav.ts`.
- Modify: `src/ui.tsx` (remove `ModelChip`), `src/pages/{Home,CasePage,Import,Integrations,Outreach,Petitions,Reports}.tsx`, `src/landing/Landing.tsx`, `src/tour/steps.ts`
- Modify: `packages/web/test/ui-honesty.test.tsx` (or a new `test/no-ai-branding.test.ts`), `test/nav.test.ts`, `test/landing.test.tsx`, `test/tour.test.ts`

**Interfaces:**
- Produces: a test that reads every file under `src/` and expects no match for `/Nexus|deepseek|glm-|kimi|open models|AI steps|AI activity|ModelChip/i`.

- [ ] **Step 1: Write the failing test.** Run it. Expected: FAIL, listing the offending files.
- [ ] **Step 2: Remove the mentions.** The case page keeps the per-fact quote and page, and the counts "N checked against the page · N to confirm · N couldn't be read", with no model names. Import shows progress as "Reading <file> page N" with no model. Integrations drops the AI provider card; a missing key never shows as a message to the lawyer. Home drops the AI activity panel. The landing page drops the Nexus section and its stats. Leave `/api/public/stats` alone if tests use it, but the landing page stops reading it.
- [ ] **Step 3: Run** the web suite and typecheck. Expected: PASS.
- [ ] **Step 4: Commit.**

### Task 5: Outreach page as an inbox-style list with bulk actions

**Files:**
- Modify: `src/ui.tsx` (shared `ListRow` and `useSelection`), `src/pages/Outreach.tsx`, `src/api.ts` (types for the new routes)
- Test: `packages/web/test/outreach-page.test.tsx` (React Testing Library, like `case-page.test.tsx`)

**Interfaces:**
- Consumes: Task 3's routes and `followUpDue`.
- Produces: `useSelection<T extends string>(ids: T[]): { selected: Set<T>; toggle(id: T): void; all(): void; none(): void }` and `<ListRow onOpen title sub right selected? onSelect? />`. Tasks 6 and 7 reuse them.

- [ ] **Step 1: Write the failing tests.**
  - The page renders one row per client with no email editor visible.
  - Clicking a row shows only that client's panel.
  - "Select all" plus "Send first email" posts `/api/outreach/send` with every selected id, after the confirmation lists the names.
  - The Scheduled tab shows each client's date, soonest first.
- [ ] **Step 2: Run.** Expected: FAIL.
- [ ] **Step 3: Implement.**
  - The tabs are Ready to contact, Scheduled, Follow-up due, Sent and Not eligible, plus an "Email template" button that opens the editor with its checks.
  - The client panel shows the email as it will go out, a Send button and "Edit for this client" (the existing PUT route).
- [ ] **Step 4: Check in the browser.** Run `preview_start` against the dev server and check a single send, a bulk send and the template editor. Expected: no console errors.
- [ ] **Step 5: Commit.**

### Task 6: Petitions: queue, stages, checklist, documents

**Files:**
- Modify: `src/pages/Petitions.tsx`, `server/api.ts` (`GET /api/petitions/:id/forms/:form.pdf`; fields PUT and attest refuse when the status is `ready`; the review runs after each fields save)
- Modify: `server/forms/packet.ts` (`buildPacket` takes an optional `only?: string` form key)
- Test: `packages/web/test/forms-api.test.ts`, new `test/petitions-page.test.tsx`

**Interfaces:**
- Produces: `GET /api/petitions/:id/forms/:form.pdf` returns one filled form, or 404 for a form that isn't in the packet. `PUT /api/petitions/:id/fields` on a `ready` petition returns 409 "Reopen the petition to change it."

- [ ] **Step 1: Write the failing tests.**
  - The single-form PDF holds only that form's page count.
  - A fields PUT on an approved petition returns 409.
  - After Reopen it returns 200.
  - The page's To draft tab lists only paid clients. A paid client who is `waiting` shows "qualifies on <date>" and a disabled "Start drafting".
  - The checklist shows "n fields for you", "Criminal history checked with DPS" (with the why text) and "Consistency check".
- [ ] **Step 2: Run.** Expected: FAIL.
- [ ] **Step 3: Implement.**
  - The tabs are To draft, In progress, Approved and Filed, as list rows.
  - The editor has a Documents list (Open and Download per form, plus Download all), the Before approval checklist, "Save draft", "Approve for filing" (with a confirmation) and "Reopen".
  - The proofread button is removed. The consistency check runs automatically after a save; the client calls the review route after a successful PUT.
  - Status labels are In progress and Approved.
- [ ] **Step 4: Check in the browser.** Expected: a full start → save → approve → reopen pass.
- [ ] **Step 5: Commit.**

### Task 7: Leads funnel and expandable stage lists; Home agrees

**Files:**
- Modify: `src/homeData.ts` (`funnelCounts(cases): { label: string; n: number; href: string }[]`), `src/pages/Home.tsx`, `src/pages/Leads.tsx`, `src/pages/Court.tsx` (rows with `ListRow`, one line per petition, click to open)
- Test: `packages/web/test/homeData.test.ts`, new `test/leads-page.test.tsx`

- [ ] **Step 1: Write the failing tests.**
  - `funnelCounts` on a fixture set gives the cumulative "reached" numbers. A drafting client counts under Paid.
  - Leads renders stage tiles with counts and no client names until a tile is clicked. The expanded list scrolls (max-height set).
- [ ] **Step 2: Run.** Expected: FAIL.
- [ ] **Step 3: Implement.** Home and Leads both read `funnelCounts`.
- [ ] **Step 4: Run** the suite. Expected: PASS.
- [ ] **Step 5: Commit.**

### Task 8: Case page as a list of charges with their own documents

**Files:**
- Modify: `src/pages/CasePage.tsx`
- Test: `packages/web/test/case-page.test.tsx`

- [ ] **Step 1: Write the failing tests.**
  - The page lists each charge with its result pill, and no document rows show before a charge is selected.
  - Selecting a charge lists exactly `ChargeSummary.files` as rows.
  - Clicking a document row shows its facts.
  - The top action depends on the stage:
    - a new eligible client → "Contact";
    - waiting → "Scheduled for <date>";
    - said yes → "Record payment";
    - paid → "Start drafting";
    - drafting → "Open draft".
- [ ] **Step 2: Run.** Expected: FAIL.
- [ ] **Step 3: Implement it.** Record payment is a dialog (check, cash or waived, plus a note) that posts `/api/payments`.
- [ ] **Step 4: Check in the browser** on a client with several charges (pick one from the seed with 2+ arrests).
- [ ] **Step 5: Commit.**

### Task 9: Reset workspace out of the sidebar

**Files:** `src/ui.tsx`, `src/pages/FirmSettings.tsx`, `server/api.ts` (`Firm.visitorCopy: boolean`)

- [ ] **Step 1: Write the failing test.** The sidebar has no "Reset workspace". Firm settings shows a "Sample firm" card with Start over only when `firm.visitorCopy` is true.
- [ ] **Step 2: Implement it, run the tests and commit.**

### Task 10: Forms the filing also needs

Depends on the research report and on Vamshi's yes before downloading any new official form.

**Files:** `server/forms/catalog.ts`, `server/forms/maps/*`, `server/forms/forms.ts`, `scripts/forms.ts`, `forms/sources.json`. New firm-made documents go in `server/forms/letters.ts`: the clerk cover letter, plus an agency letter for each agency in the order after a grant.

- [ ] **Step 1: Write the failing tests.**
  - An expunction packet's documents include the Civil Case Information Sheet, if the rule is confirmed for these filings, and the clerk cover letter.
  - A granted petition offers one agency letter for each agency named in the order.
  - The petition's history records "Sent to <agency>" and "Confirmed by <agency>".
- [ ] **Step 2: Implement it, run the tests and commit.**

### Task 11: Replay, seed, review, deploy

- [ ] Run `pnpm story` with real Nexus, and check that seed/firm.json follows every rule in Global Constraints. Run `pnpm hero` if the landing page changed. Then run `pnpm seed --force`.
- [ ] Run reader, judge and web tests and the typecheck. All must pass.
- [ ] Final whole-branch review: one fresh reviewer, given this plan's Review Focus.
- [ ] Fix the Critical and Important findings (red then green), seed remote, deploy, and check `/api/check` live.
