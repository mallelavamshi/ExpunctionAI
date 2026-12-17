# Expunction AI as a hosted platform: design

Status: approved by Vamshi on 2026-12-17 ("Yes, approve"), together with the landing and tour mock-ups and the Workers Paid plan.
Deadline: the HackerSquad submission is due Mon Dec 21, 07:59 UTC, and the demo video is recorded after this ships.

## Why

Judges score the build on whether it works end to end, and on what they see in the demo video and the repo. Today neither shows that well:

- A fresh download opens with every number at zero. The read cases live in `out/`, which git ignores.
- There is no hosted link, and the server only listens on the owner's machine.
- The firm's saved data has no outreach history: 0 emails, 0 payments, 0 petitions. Every chart past "screened" is empty.
- "Demo" is written on 8 screens, the Connect buttons do nothing, and client addresses are `@example.com`. The app reads as a stand-in, not a platform.

Goal: a judge opens one link, lands on a striking page, clicks into a firm that is already mid-flight, and can run the whole flow themselves without anything breaking for the next judge. A fresh download of the repo gives the same firm on a laptop.

## Goals (from Vamshi, 2026-12-17)

1. **Landing page:** striking, with a button into the dashboard. No sign-up or sign-in.
2. **Seeded firm, in both the hosted app and the repo:** clients already checked, spread across every stage of outreach and filing, so the charts and graphs show what the platform does. Also clients not yet checked, so a judge can test the flow.
3. **The judge's flow** is smooth and breaks nothing.
4. **Guided tour:** every time someone enters the dashboard, a pop-up asks whether they want a tour. Yes walks through each feature with Back, Next and Skip.
5. **PDFs:** pages prepared before deploy (option A below).
6. **Nothing feels like a facade:** it reads and works like a full platform.

## Non-goals

- Sign-up, sign-in, or more than one firm.
- Uploading your own PDFs. A public upload box would invite real people's criminal records.
- Real email delivery and real card payments (Vamshi chose B: keep both inside the app).
- Court e-filing.

## Anti-goals: it fails if

- A judge's actions show up for the next judge.
- Anyone with the link can run up the Nexus bill without limit.
- A screen says "demo", shows a button that does nothing, or shows numbers no code produced.
- The sample firm's or lawyer's name matches a real firm or lawyer.
- Any sample client's facts were typed in by hand instead of read from their PDFs by the reader.

## Approaches considered

**Hosting.** Azure Container Apps (the Azure CLI was already signed in) or Render or Fly.io were offered. **Vamshi chose Cloudflare: Workers, R2 and D1.** The API is already Hono, which runs on Workers as-is.

**PDF engine on Workers.**
- **A, chosen:** a script runs mupdf on the owner's machine over the PDFs of the unread clients. It stores each page's text, plus an image for scanned pages, in R2. On Import the Worker loads those pages and Nexus Auto reads them live (same calls, same 4–5 s). Cost: the hosted app can only read PDFs prepared ahead of time, which is fine without uploads.
- B: run mupdf (9.9 MB of WebAssembly) inside the Worker. It needs the Paid plan, has never been tried on Workers, and a scanned page could approach the 128 MB memory limit. Kept for when uploads are wanted.

**Email and payments.**
- A: Stripe Checkout in test mode and Resend email, with a copy to the judge's own address.
- **B, chosen:** both stay inside the app as built-in channels. Email goes to an in-app client mailbox; payment is an in-app checkout that records the fee and never asks for card details. Resend and Stripe adapters are written and tested, and switch on only when their keys are set.

## Design

### Pages and routes

- `/`: the landing page.
- `/app`: the dashboard (today's React app). The client portal moves to `/app#/portal/<token>`.
- Both are static assets served by the Worker. The API stays under `/api/*`.

### Landing page

- Says what the product does for a defense firm in one line, then shows it: the sample firm's live numbers (from the API, not typed in), a product screenshot or live preview, and the measured speed ("reads a client's file in about 5 seconds", from the AI log).
- How it works in 4 steps: read the file → check eligibility in code → reach the client → file the petition.
- What keeps it safe: every fact quoted from its page, rules in code with no AI deciding eligibility, nothing reaches a client until the lawyer approves it.
- "Built on Fireworks Nexus Auto", with the models the AI log actually recorded.
- One main button, "Open the dashboard", plus a link to the GitHub repo. No sign-up.
- Same teal look as the dashboard. The layout follows the mock-up `packages/web/mocks/landing.html` (local only, not in git). The hero is Marcus Bell's real sample acquittal order, with its quotes highlighted, the facts read from them, and the result the app produced. The numbers on the page come from the API at load.
- Type: Schibsted Grotesk for headings, Inter for text (as in the dashboard), Source Serif 4 for the court paper. All three are self-hosted, not loaded from Google.

### The sample firm

- **Rename the firm and the lawyer.** "Reyes Defense Law, Houston" is close to a real Houston defense lawyer (Law Office of George D. Reyes). Pick a fictional firm and lawyer name, and check both with a web search before deploy. Read the firm name from one place (`FIRM`), not hard-coded on Home.
- **About 45 checked clients:** the 9 in `fixtures/cases` plus about 36 new ones.
  - New clients come from a data-driven generator: one table row per client, built with the existing PDF helpers (typed pages, scans, faxes).
  - The mix covers every route the rules know: acquittal, no charge filed, dismissed, limitations run, deferred adjudication, conviction, barred offenses, missing facts, questions of law.
  - Some become eligible between Dec 2026 and Mar 2027, so the 90-day chart has steps whenever a judge visits.
  - The generator also writes each client's expected result, so `pnpm score` checks the reader against all of them.
  - Every client is read by the real reader through Nexus Auto. The results are committed under `seed/cases/`. No reader output is typed by hand.
- **6–8 unread clients** for judges to import live: the 6 in `fixtures/inbox`, plus up to 2 more. Their prepared pages (text, and images of scanned pages) are committed under `seed/pages/` and uploaded to R2.
- **Firm history, March to December 2026,** made by running the app's own code with an injected clock, not by writing records by hand.
  - Outreach drafts, client explanations and petition proofreads are real Nexus Auto calls made at seed time.
  - Clients are spread across every stage: drafted, emailed, opened, verified, said yes, paid, petition drafted, ready, filed, hearing set, granted, denied, and some never contacted.
  - The output is committed as `seed/firm.json`, so a fresh download has it with no key.

### Data: D1 and R2

- **D1 tables:** `workspaces`, `cases` (reader output per client), and one table per record kind the store holds today: confirmations, outreach, messages, portals, explanations, payments, petitions with their court history, ai_events, imports. Every row carries `workspace_id`. The seeded firm lives in workspace `base`.
- **R2:** `pdf/<caseId>/<file>.pdf` for viewing, and `pages/<caseId>/…` for the prepared pages of the unread clients.
- The judge rules still run on every request, in code, from the reader output plus this workspace's confirmations.

### One copy per visitor

- On the first request, a visitor gets a random workspace id in an HttpOnly cookie. The `base` firm's records are copied into the new workspace.
- Clients a visitor imports belong to that workspace only.
- A "Reset workspace" action in the top bar copies `base` again.
- A daily Cron Trigger deletes workspaces unused for 24 hours.
- One quiet line in the hosted app says: "Sample firm · your changes are private to this browser and reset after 24 hours."
- The demo date stays per browser, as it is today.

### Limits on AI use

- Nexus Auto is called by four actions: Import, outreach draft, client explanation and petition proofread.
- Each workspace gets 3 imports and 20 other AI steps a day. The whole site gets 400 AI calls a day.
- Past a limit, the button says why and when it resets. Outreach, explanations and proofreads fall back to their templates or a code-only check, as they already do when a call fails.
- The Nexus key is a Worker secret. Vamshi creates a separate Nexus service-account key for the hosted app, so it can be revoked after judging.

### Email and payments inside the app (option B)

- **Email:** approved outreach is delivered to the client's in-app mailbox. A "Client mailbox" view shows each client's emails as they would see them, and the private link opens from there. The lawyer's Inbox shows sent mail as "Delivered to the client mailbox". Client addresses use a domain that cannot be mistaken for a real one, shown consistently.
- **Payments:** the portal's checkout shows the fee and records the payment with the method "In-app checkout". It never asks for card details. The Payments page shows the ledger.
- **Adapters:** a Resend email transport and a Stripe Checkout adapter (session creation plus webhook signature check). Both are written and tested with recorded responses, and switch on only when `RESEND_API_KEY` or `STRIPE_SECRET_KEY` is set. The Integrations page shows each channel as "Built in · in-app mailbox", "Built in · in-app checkout", and so on, with how to connect the real provider.
- **Court e-filing:** shown as "Filed by the lawyer, tracked here", with no Connect button.
- **The word "demo" is removed from every screen.** Buttons that do nothing are removed.

### Guided tour

- Each time the dashboard loads (opening `/app`, not moving between its pages), a pop-up asks: take a tour, or explore on your own.
- Yes runs about 10 steps:
  1. Home tiles
  2. The 90-day chart
  3. The Case library
  4. A case page with quotes
  5. Import, reading a client live
  6. Outreach draft and its checks
  7. The client mailbox and portal
  8. Petitions and proofreading
  9. The Court tracker
  10. AI activity
- Each step highlights the part it describes and moves to its page if needed. It has Back, Next, Skip and "3 of 10". The whole tour works with the keyboard.
- A "Tour" button in the top bar starts it again.
- The look follows the mock-up `packages/web/mocks/tour.html`: a centred pop-up offering the tour, then a coral outline around each step's part of the screen, with a card beside it.
- Built in-house: a small component and a list of steps. No new dependency.

### Fresh download

- `pnpm install && pnpm dev` runs the same Worker locally through the Cloudflare Vite plugin. The local D1 and R2 are seeded from `seed/` on first start. It opens on the landing page with the full firm, and no Cloudflare account is needed.
- Without a Nexus key in `.dev.vars` (or `.env`), everything seeded works. Import and the three AI drafting actions say a key is needed and show where to put it.
- `pnpm deploy` creates nothing on its own: `wrangler` asks the owner to sign in, then deploys and seeds the remote D1 and R2.
- The old Node dev server (`server/dev.ts`) goes away. `pnpm read`, `pnpm judge` and `pnpm score` stay as Node command-line tools.
- The README gets a "Try it" section (hosted link, and the three commands), updated screenshots, and the teal look in place of lavender.

### Calls made after the builder check (my calls)

- **Petition blanks.** No PDF holds a client's sex, race, address at arrest, driver's license or Social Security number, so these blanks can never be filled today.
  - Every client file gains a firm intake sheet, a typed PDF of the kind firms keep. The reader learns it as a new document type and reads those fields with quotes, like any other fact. Nothing is typed into the database by hand.
  - Identifiers are plainly fictional: Social Security numbers use the 000 area, which is never issued.
  - The screens show only the last 4 digits. The full value appears in the petition text alone.
  - Agency mailing addresses and the lawyer's bar number come from a firm directory on the Firm settings page, seeded once. Those are firm records, not client facts.
  - The new cause number is assigned by the clerk at filing. It is entered on the Court tracker's "filed" step, so "ready" no longer waits for it. Every other blank still blocks "ready".
  - Result: a judge can take a petition to "ready" without typing anything.
- **When the reader gets a generated client wrong:**
  - If the fault is the reader's, fix the reader with a test and re-read. That is the precedent from the inbox cases.
  - If the fault is the document's, fix the document.
  - Never re-run a read until it happens to pass.
  - Seeded lawyer confirmations accept a scanned value only when it matches the generator's truth. A wrong value is rejected, as a lawyer would, and the client stays where the app puts it.
  - Known misreads already in the hard cases (Pryor's court) stay and show as they do now.
  - If one client still fails after half a day of reader fixes, it leaves the mix rather than being patched.
- **Moving the date is a look-ahead.** The +1 day, +1 week and date controls show the firm on that day, but actions such as drafting, approving, the portal and petitions are paused while the date is moved. A banner says "Looking ahead to Dec 24. Actions are paused. Back to today." The tour uses it that way: jump a week, watch a client turn eligible, come back. Records always carry real times.
- **Nexus key for the hosted app.** If Vamshi has made a new service-account key by deploy time, it goes in as the Worker secret. If not, the existing app key (the one in `NEXUS_API_KEY`) goes in, and he rotates it after judging. It is never printed or committed.

## Constraints carried over

- No AI call sends an Anthropic key. Reading stays on open models.
- Every AI output goes through its code check before anyone sees it.
- Eligibility is decided by code, never by AI.
- No real email is sent and no card details are collected.
- All people, cause numbers and documents are fictional, and every PDF page says so.
- Never print API keys. Secrets go in Worker secrets or `.dev.vars`, never in git.

## From Vamshi

- A Cloudflare account, and approving the `wrangler` sign-in in the browser.
- The Workers Paid plan ($5 a month). The main eligibility request parses about 1 MB of reader output and judges about 45 clients, which will not fit the free plan's 10 ms of CPU. On the free plan the design changes: eligibility would run in the browser, and visitor copies would have to share the base records instead of copying them, to stay inside D1's free write quota.
- A new Nexus service-account key for the hosted app.

## Order if time runs short

1. Seeded firm plus Workers, D1 and R2, deployed, with Import working live.
2. Landing page.
3. Guided tour.
4. Removing "demo" and adding the in-app mailbox and checkout views.
5. Resend and Stripe adapters.

## Left to the builder

- The D1 column layout and indexes, and the migration files.
- How the Worker code is tested (for example the Workers vitest pool), and how the existing tests move.
- Exact numbers for the AI limits, within the spirit above.
- How the injected clock reaches the API code.
- The client generator's table format, and the exact client mix within the routes listed.
- The tour's step wording.
