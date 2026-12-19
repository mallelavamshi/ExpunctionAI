# Workflow and UX fixes: design

Date: 2026-12-19. From Vamshi's 14-point review of the hosted app.

## Why

Expunction AI is a case-management platform for Texas criminal-defense lawyers. Its reason to exist is one
pipeline: find former clients who qualify, reach them, get a yes and a payment, then draft and file. The
review found that the app lets a lawyer skip that pipeline (draft for a client nobody contacted), that it
talks about our AI tooling instead of the lawyer's work, and that most screens show everything open at
once. A lawyer has to be able to trust the pipeline's numbers and move through it quickly.

## Goals

- The pipeline is enforced, on the server: no petition without a payment or a recorded waiver.
- Every stage moves by itself: paid clients appear in Filing's "To draft" queue; clients who qualify later
  wait in a Scheduled list and move to "Ready to contact" on the day they qualify.
- A petition has real stages: In progress (save and edit freely) → Approved (locked) → Filed.
- No AI vendor, model name, step count or "open models" claim anywhere a lawyer or client looks.
- Lists, not walls: one line per item, click to open one item; counts that expand into scrolling lists.
- Outreach in bulk: select clients, send. One email the firm approves once; code fills the first name.
- The filing packet is shown as its separate documents, with the forms a Texas filing also needs.

## Non-goals

- No change to the reader, the rules engine or eligibility results.
- No real email sending or card collection (unchanged: in-app mailbox and in-app checkout unless keyed).
- No scheduled jobs on the server: "moves by itself" means the lists are worked out from today's date.

## Anti-goals

- A count on one screen that disagrees with the same count on another.
- Any path, UI or API, that produces a petition for a client who hasn't paid or been waived.
- Developer messages in the product ("no Nexus key is set").

## Decisions

Vamshi decided:
- Clients who qualify on a future date are **scheduled**, not emailed early.
- Drafting comes only after eligible → outreach → yes → payment.
- Reset workspace is not for lawyers.

My calls (correct any):
- **Offline payment or waiver.** A lawyer can record a payment by check or cash, or a fee waiver, from the
  client's case page. That is the only way around the portal checkout, and it is recorded like a payment.
- **Statuses keep their stored names.** `draft` shows as "In progress", `ready` as "Approved"; no data
  migration. "Approve" asks for confirmation and locks the fields; "Reopen" goes back to In progress.
- **Not started** is a paid client with no petition record: they sit in "To draft". "Start drafting"
  creates the record (In progress). A petition in progress or approved is "Drafting" on the Leads board,
  not "In court".
- **The proofread button goes.** A consistency check (names, dates and cause numbers across the forms)
  runs by itself after each save and shows as one line in the "Before approval" checklist. It never blocks
  approval. Blanks and the criminal-history check are separate checklist lines, each saying why.
- **Outreach email is a firm template**, not written per client by AI: a first email and a reminder, each
  edited and approved once (Outreach → Email template), run through the existing outreach checks. A
  client's email can still be edited for that client alone.
- **Reminders** are a "Follow-up due" list (emailed 5+ days ago and not opened, or opened 7+ days ago
  with no yes) with one-click "Send reminders". At most two reminders per client.
- **The AI activity page and every model chip are removed.** The case page keeps what a lawyer uses:
  each fact's quote and page, and how many facts were checked against the page or need confirming.
- **Reset workspace** moves from the sidebar into Firm settings, shown only on visitor copies of the
  sample firm.

## Design by area

### Pipeline rules (server)
- `POST /api/petitions` refuses unless the case has a payment (any method, including `waived`) and the
  finding is eligible today.
- `POST /api/outreach/:caseId/draft|send` and the bulk send refuse a client whose best result is
  `waiting`: "Scheduled: qualifies on <date>." A portal already sent to a waiting client keeps working.
- New `POST /api/payments` records `check`, `cash` or `waived` for an eligible client (amount 0 for a
  waiver), once per client; it posts to the Inbox like a portal payment.
- `Stage` gains `drafting` (petition in progress or approved); `petition` is no longer used for that.

### Outreach (`Outreach.tsx`, `/api/outreach/*`)
- Tabs: Ready to contact · Scheduled (with each client's date, soonest first) · Follow-up due · Sent ·
  Not eligible. Each tab is a one-line list with checkboxes and "Select all"; the action bar sends the
  first email or reminders to the selected clients after a confirmation listing them.
- Clicking a line opens that client's panel only: the email as it will go out, Send, Edit for this client.
- Email template editor with the existing checks; sending is refused while the template fails a check.
- New `POST /api/outreach/send` `{ caseIds, kind: "first" | "reminder" }` returns each client's result.

### Leads and Home
- Leads: a funnel of "reached" counts at the top, the same numbers as Home's "From file to order". Below,
  stage tiles with counts (Emailed, Opened, Saw result, Said yes, Paid, Drafting, Filed, Decided); clicking
  one expands its clients as a scrolling list.

### Petitions (`Petitions.tsx`)
- Tabs: To draft (paid, no petition; "Start drafting") · In progress · Approved · Filed. One line each.
- Editor: a "Documents" list (each form in the packet, its status, open or download one, or all as one
  PDF). A "Before approval" checklist: fields left for you (n), criminal history checked with DPS (why it
  is needed), consistency check (n to look at), saved. "Save draft", "Approve for filing", "Reopen".

### Case page (`CasePage.tsx`)
- Top action follows the stage: Contact (not emailed), Scheduled for <date>, Waiting for the client,
  Record payment, Start drafting, Open draft.
- The client's charges as a list, each with its result pill. Selecting one shows its result and, beside
  it, that charge's own documents (`ChargeSummary.files`) as rows; a row opens its pages and facts.

### Product copy
- Remove: AI activity page and nav item, `ModelChip`, Nexus and model names on every page, the landing
  page's "Every AI step runs on Fireworks Nexus Auto" section, "proofread by Nexus Auto" subtitles, model
  counts on Home and the case page, the "Template: no Nexus key is set" message.
- The Fireworks/Nexus story lives in the README and the demo video.

### Forms
- The packet's forms listed as separate documents (they already exist: petition, notice of hearing,
  proposed order, exhibits; nondisclosure petition and order).
- Add, once confirmed against official sources: the Civil Case Information Sheet (TRCP 78a), a cover
  letter to the clerk, and after a grant a letter for each agency named in the order, with a record of
  which agencies confirmed. Downloading any new official form waits for Vamshi's yes.

## Constraints (unchanged)
- No word "demo" in user-facing text; no button that does nothing.
- Demo data stays fictional; outreach never really sends; payments never collect card details.
- `src/` must never import `server/forms/data.ts`.
- Commit locally on `feat/hosted-platform`; nothing pushed without Vamshi's yes.

## Left to the builder
- Exact copy, layout and spacing within the existing teal look.
- Seed story changes so the sample firm follows the rules (Cantu and Raman are not emailed before they
  qualify), then a real replay with Nexus.
