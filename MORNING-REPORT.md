# Morning report: December 15, 2026

Work ran from 00:32 to about 02:00 CST on branch `feat/case-reader`. **Nothing is committed or pushed.** Everything is in the working tree for you to review.

## The short version

- **The app is finished.** Every sidebar screen works, and there is now a client portal. Run `pnpm web` and open http://localhost:5180.
- **Nexus Auto is used in the app** for three new jobs: drafting outreach emails, explaining results to clients, and proofreading petitions. Code checks each output before anyone sees it, and I checked each in the browser.
- **5 hard cases:** Nexus Auto read 16/16 documents and 104/105 facts (99%). The one miss is debatable (see below).
- **6 inbox cases** are made and **not run**, as you asked. The answers I worked out by hand are in `fixtures/inbox/EXPECTED.md`.
- **6 coding jobs were delegated to Nexus Auto workers**, for about $1.73 in all. The log is in memory: `nexus-delegation-log.md`.
- **Tests:** 155 pass (reader 57, judge 27, web 71). All three typechecks and the production build are clean.

## Try it (about 5 minutes)

1. **Home:** KPIs, what needs you, and a new funnel at the bottom that runs from "Screened" to "Granted".
2. **Outreach:** click **Draft with Nexus Auto** for a client. The draft appears under **Drafts** with 9 checks, all passed, and the model that wrote it. Type a case detail into the email (try "Fort Bend") and click **Save and recheck**. The check fails and **Approve** turns off.
3. Approve a clean draft. Under **Sent**, click **Open the client's page (demo)**. That is what the client sees.
4. In the portal, enter the client's last name and date of birth (the case page header shows "Born ..."). Read the explanation Nexus Auto wrote, click **Yes, go ahead**, then **Pay $1,500 (demo)**. No card is asked for and nothing is charged.
5. **Leads** and **Inbox** update by themselves. On **Petitions**, the paid client is at the top. Click **Draft petition**, then **Proofread with Nexus Auto**.
6. Fill the [blanks], or the server refuses **Mark ready**. Then use **Court tracker** for filed, hearing and granted.
7. **Import** lists the 6 unread inbox folders. Clicking **Read with Nexus Auto** runs your morning check from the app.
8. **AI activity:** every Nexus Auto call, with model, time, tokens and what the checks caught.

## What was built overnight

| Screen | What it does |
|---|---|
| Import | Reads a client's folder of PDFs with Nexus Auto and shows progress; the case then joins the library |
| Screening reports | A printable one-page summary per client, written by code with no AI |
| Outreach | AI first emails. The AI sees only the first name and firm details. 9 code checks, one retry, then a template. You approve each one. Demo outbox only |
| Client portal | Identity check (locks after 5 tries), then an AI explanation, a yes, and a demo payment |
| Leads | A board from emailed to in court that moves as clients act |
| Petitions | Drafts written by code from verified facts, following the art. 55A.253 contents, with [blanks] for missing facts. AI proofreading with code filters |
| Court tracker | Ready, filed (with cause number), hearing set, granted or denied, with history |
| Inbox, Payments, AI activity, Integrations | Client activity and the outbox; demo payments; every AI call; what is connected and what is demo |
| Home funnel; case-page buttons | Screened to granted; links to the report and the petition |

**Storage:** a small JSON file at `data/store.json` (gitignored). It holds confirmations, drafts, messages, portal links, payments, petitions and AI events. Scan confirmations now survive a reload.

## What Nexus Auto did

**Coding workers** (headless `claude -p` through Nexus Auto, each limited to listed files; I reviewed every diff and reran its tests):

| # | Job | Served by | Cost |
|---|---|---|---|
| 1 | Reader: split back-to-back documents of the same type | claude-opus-5-5 | $0.76 |
| 2 | Build the 6 inbox cases (16 PDFs) | deepseek-v4p1-flash | $0.02 |
| 3 | Scorer that compares reader output with answer keys (23 tests) | deepseek-v4p1-flash | $0.05 |
| 4 | Code checks for every AI draft (62 tests) | glm-5p3, deepseek | $0.32 |
| 5 | Payments and Integrations pages | claude-opus-5-5 | $0.54 |
| 6 | Court tracker page | deepseek-v4p1-flash | $0.04 |

All six were done on the first try. Two of them were routed to Claude Opus by Nexus Auto itself (see the decisions below).

**Reading the 5 hard cases.** These are fictional scans with skew, coffee stains, stamps, handwriting, faxes, a page rotated 90°, a phone photo, a watermark, and a hidden OCR layer full of misreadings. The answer keys are in `fixtures/truth/`. Run `pnpm score` to repeat the check.

| Case | Documents | Facts |
|---|---|---|
| brennan-skyler | 3/3 | 15/15 |
| castillo-rhea | 3/3 | 26/26 |
| nguyen-tasha | 5/5 | 24/24 |
| pryor-jamal | 2/2 | 14/15 |
| whitfield-dana | 3/3 | 25/25 |

- **The one miss:** Pryor's court came back "400TH JUDICIAL DISTRICT", while the key says "400th District Court". The page shows both phrases, so the key may be too strict. The fact is marked "confirm (scan)", so you would see it before relying on it.
- **Judge results:** on all 5 cases they match what I worked out by hand.

**Nexus Auto in the app.** Every result is tested on a scratch copy of the data:

- **Outreach emails:** 8 of 8 drafts passed every check on the first try (1.9–4.1 s). A draft I edited to include the county, the cause number and a link was blocked.
- **Client explanations:** the first prompt failed its own checks twice. It promised a result and didn't mention attorney review, so the template went out instead. After I tightened the prompt, 3 of 3 passed.
- **Petition proofreading** caught real problems with the AI itself:
  - 4 of its first 12 issues said to cite Chapter 55. Texas replaced Chapter 55 with 55A on January 1, 2025. Code now drops those, and the prompt says so.
  - The routed deepseek model then spent its whole token budget thinking (1,800 tokens, then 8,000) and never answered. Sending `reasoning_effort: "none"` fixed it: 3 of 3 runs finished in 1.7–8 s.
  - It also found a real bug in my petition template, "Harris County County Clerk", which is now fixed.
- **Import:** a copy of Pryor's folder read in 4.1 s (15 facts, 5 calls). The judge gave the same result as the original.

## Bugs found and fixed overnight

1. **Reader:** a scan with a hidden, garbled OCR layer was treated as clean text, so 9 facts failed their quote check. `looksGarbled()` now treats such pages as scans.
2. **Judge:** two dismissal orders in one PDF merged into one charge. The join now keeps documents apart by page range. A test covers it.
3. **Petition grounds** used the lawyer-screen text, which is shortened and informal ("That isn't one of the reasons…", "reasonable do…"). They are now written formally from the facts.
4. **Proofreader:** outdated law and the token-limit stall, as described above. Failed AI calls are now logged with their token use.
5. **Smaller fixes:**
   - A long [blank] slipped past the "no blanks before ready" rule.
   - The Leads board overflowed.
   - The browser tab kept the portal's title.
   - Petition text didn't wrap.
   - New drafts didn't open their tab.
   - The confirm endpoint replied "ok" to a malformed answer. It now refuses it. Confirmations are tested end to end: saved to the store, then applied by the judge.

**One incident to know about.** A patch script of mine failed midway and emptied `packages/web/server/petition.ts`. I had read the full file just before, so I rewrote it from that copy with the planned changes. Four new tests cover the petition drafter, and every test passes. The other files were checked, and none were empty.

## Decisions for you

1. **Commit:** nothing was committed. There are 23 changed files and about 40 new ones. `animations/` and `nexus-test/` stay untracked as before. `packages/web/dist/` is now gitignored.
2. **Storage:** is a JSON file fine for the demo, or do you want a real database?
3. **Nexus Auto routed 2 of 6 coding workers to Claude Opus** ($1.30 of the $1.73). `nexus auto --providers fireworks` would keep workers on open models. It changes your global Nexus setting, so I left it alone. The app's own calls never send an Anthropic key and were all open models.
4. **Pryor answer key:** loosen it to accept "400TH JUDICIAL DISTRICT", or keep it strict?
5. **Petition wording:** two grounds sentences are my own wording, not checked by a lawyer:
   - "released, and the charge did not result in a final conviction, is no longer pending, and did not result in court-ordered community supervision"
   - the limitations sentence, which cites art. 12.05(b)

   Worth a look before the demo.

## Not verified

- **The 6 inbox cases:** not run, by design.
- **Print:** I didn't print or open a print preview of a report or petition.
- **Court tracker buttons:** tested through the API (draft → ready → filed → granted, and blocked moves), not by clicking each button.
- **Phone-width layouts:** not tested.
- **Real email and real payments:** both are demo only, as agreed.
- **Run variation:** proofreading still lists some low-value issues. Nexus Auto routes calls differently from run to run.
