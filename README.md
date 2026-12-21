<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/logo-dark.svg">
  <img src="docs/logo-light.svg" alt="Expunction AI" height="56">
</picture>

# Expunction AI

Tracks when each former client becomes eligible to clear their record, reaches out in the attorney's name, and has the expunction (expungement) petition ready for one-click attorney approval. Nobody makes the first move: clients don't know to ask, and attorneys don't want to sell. Expunction AI does. Built for the Fireworks Ultra-fast Buildathon (Dec 14–20, 2026). Every AI step runs on Fireworks Nexus Auto.

**Try it:** https://expunction-ai.m-vamshikrishna22.workers.dev. No sign-up. Each visitor gets a private copy of a sample defense firm, with 45 fictional former clients. The rules engine implements Texas law today (Code of Criminal Procedure ch. 55A and Government Code ch. 411).

![The landing page](docs/screenshots/landing.jpg)
![The dashboard](docs/screenshots/dashboard.jpg)

## What the sample firm shows

The firm is mid-way through its work, so every screen has real history to show:

- **Already checked:** 45 clients whose court papers Nexus Auto has read and the rules have judged. 31 are eligible today, 8 more qualify in the next 90 days, and the rest wait on a fact or are barred.
- **At every stage of outreach:** 22 emailed, some opened, some confirmed who they are, 14 paid, and petitions drafted, filed, set for hearing, granted (4) and denied.
- **Not yet checked:** 8 clients' folders wait in Import. Reading one runs Nexus Auto live, page by page, and adds the client to the library.

That history was made by playing a script through the app's own API (`pnpm story`). Every draft, explanation and proofread in it is a real Nexus Auto call, checked by code. Nothing was typed by hand.

A guided tour (10 steps, skippable) is offered each time the dashboard opens. The date control moves the judging day forward to see who qualifies next week; actions pause while you look ahead.

## Case-document reader (`packages/reader`)

Turns a client's papers (PDFs, or photos and scans as JPG or PNG) into facts with proof. It reads whatever a firm has: typed court orders, handwritten arrest reports, faxed jail forms, phone photos, pages turned sideways.

1. **Load pages.** Each page's text is laid out in reading order from where every character is drawn, so an entry typed onto a form reads beside its label (a filled PDF stores its entries after the printed text). A page without a text layer, or with a garbled OCR layer, is read from its image. A typed page that also carries a signature, handwriting or a stamp is read from its text and its image together.
2. **Classify each page** by what it does (arrest record, charging instrument, dismissal, judgment, DPS history, …), keep the title the paper gives itself, and turn sideways or upside-down scans upright. Pages are grouped into documents.
3. **Extract facts.** Every field is offered for every paper, so a form the reader has never seen still gives its facts. Each fact has a value, the page it's on, the exact quote that shows it, and how legible it was.
4. **Check every fact in code.**
   - *verified*: the quote is on the page's text layer and backs the value.
   - *confirm*: read from a page image (a scan, or handwriting or a signature on a typed page), or only partly legible, so the lawyer confirms it.
   - *couldn't read*: the value is there but illegible. The case page asks the lawyer to type it from the original.
   - *unverified*: the quote is missing or doesn't back the value. Never used for eligibility or a petition.

   Numbers and names with a known shape are checked too: a TRN must be 10 digits, a State ID 8, and a judge's name must appear beside "Hon." or "Judge".
5. **Never stop on one paper.** If Nexus Auto gives no usable answer for a paper after two tries, that paper is marked unread and the rest are read; the case page says which, and the petition leaves its facts for the lawyer.

Every call sends `model: "auto"` to Nexus and records which model served it. Nexus Auto routes to Claude only when a request carries an Anthropic credential. The reader never sends one, and every call it has recorded so far was served by an open model. For a hard limit, `nexus auto --providers fireworks` allows only Fireworks-hosted models. That setting is global: it applies to every tool that uses Nexus.

## Eligibility check (`packages/judge`)

Decides, for each charge, whether the client can get an **expunction** (Code of Criminal Procedure ch. 55A) or an **order of nondisclosure** (Government Code ch. 411, subch. E-1), and from what day. These are plain rules plus a date, with no AI. The same facts and the same day always give the same answer.

1. **Join documents into arrests and charges.** Court papers match by cause number. Booking sheets, DPS histories and decline letters match by offense name and arrest date.
2. **Use only trusted facts.** A fact is trusted if it was verified on the page or the lawyer confirmed it. If a result leans on a scan, it says *confirm facts* and gives the answer it would reach once the facts are confirmed. Unverified facts are left out.
3. **Apply the rules.**
   - Expunction routes: acquittal (55A.002), no charge filed (55A.052, waits 180 days / 1 year / 3 years from the arrest), dismissed for a listed reason (55A.053), or dismissed and limitations has run (55A.054).
   - Nondisclosure routes: after deferred adjudication (411.072, 411.0725, 411.0726) or after a conviction (411.073, 411.0731, 411.0735, 411.0736).
   - Offenses on the 411.074(b) list are barred from nondisclosure.
4. **Report each result** with its status, its eligible-on date, the rule cited, the reasons, what to confirm, any question of law left to the lawyer, and every fact used with its quote.

Statuses: `eligible`, `waiting` (has a future date), `not_eligible`, `confirm_facts`, `needs_review`, `missing_facts`. Each case also gets `nextCheckAt`, the next day a result changes by itself.

It's a screening aid. The lawyer reviews every result before anything is filed.

```
pnpm judge                                  # judge every case in out/ as of today
pnpm judge raman-priya --as-of 2026-12-14   # one case, on a chosen day
pnpm judge --advance 30                     # move the clock forward 30 days
```

Results are printed and also written to `out/<case>.judgment.json`.

## Web app (`packages/web`)

One Cloudflare Worker serves the landing page, the lawyer's dashboard, the client portal and the API. Records live in D1 and documents in R2. The eligibility check runs on every request, in about 2 ms with no AI calls.

**For the lawyer**

- **Home:** who is eligible now, who becomes eligible in the next 90 days, what needs the lawyer, fees at stake, and a funnel from screened to granted.
- **Case library and case page:** every client with their best result. Each arrest, charge and remedy with its rule, reasons, eligible-on date, open items, and every fact with its quote and a link to the PDF page. Facts read from scans are confirmed with one click. Screens show only the last 4 digits of an SSN or driver's license; the full number appears only in the petition.
- **Import:** upload a client's papers (up to 20 files and 60 pages; PDFs, or photos from a phone), or pick a waiting folder. Nexus Auto reads them with progress shown, then the case joins the library.
- **Screening reports:** a printable one-page summary per client, written by code.
- **Outreach:** Nexus Auto drafts the first email. The AI sees only the client's first name and the firm's details, never the case. Code then runs 9 checks (no case details, one portal link, opt-out, no promises, length and more). If a draft fails, it is retried once and otherwise replaced by a template, and the page says why. The lawyer edits the draft, which reruns the checks, and approves it.
- **Client mailbox and Inbox:** each client's emails as they see them, with the private link they click; and the client activity that comes back.
- **Leads:** a board from emailed to opened link, saw result, said yes, paid and in court. It moves on its own as clients act.
- **Petitions:** fills the official court forms field by field: the Texas courts' and TexasLawHelp's expunction petitions and orders, and the OCA nondisclosure letter and order. Each value comes from a verified or confirmed fact (with its quote), the firm directory (the arresting agency, jail, prosecutor, clerk, court, county IT office and treasurer, each with its source page), the firm, or the client's own page. The lawyer sees the filled PDF beside every field and its source, types what nothing gives, and confirms the criminal-history attestation. A packet can't be marked ready while a required field is empty; the cause number is left for the clerk and written on every form at filing. "Proofread with Nexus Auto" lists problems; code drops any issue that misquotes the draft or cites the repealed Chapter 55.
- **Court tracker:** ready, filed (with cause number), hearing set, then granted or denied, with history.
- **Payments, AI activity, Integrations, Firm settings:** fees collected; every Nexus Auto call with model, time, tokens and what the checks caught; which channels are on; the firm's bar number and agency addresses.

**For the client:** a private link (`#/portal/<token>`). The client confirms their last name and date of birth (5 tries, then the link locks). They then read a plain-language explanation that Nexus Auto writes and code checks against their result, confirm the mailing address the court should use (prefilled from their file), say yes, and pay the flat fee.

**Email and payments.** Both work in the app with no outside service, and switch to a real one when its keys are set:

| | Without keys | With keys |
|---|---|---|
| Email | Approved emails are delivered to the in-app client mailbox. Client addresses use `client-mail.test`, which can never be a real inbox. | `RESEND_API_KEY` and `EMAIL_FROM`: sent through Resend. |
| Payments | Checkout in the portal records the fee. No card details are asked for. | `STRIPE_SECRET_KEY` and `STRIPE_WEBHOOK_SECRET`: the portal opens Stripe Checkout, and the signed webhook records the payment once it has settled. |

**Visitors and limits.** Opening the dashboard makes the visitor's own copy of the sample firm, kept by a cookie; copies close after a day unused. To share the AI fairly, each copy gets 3 imports and 20 AI drafts a day, each network 6 imports, 60 drafts and 50 copies, and the whole site 400 Nexus calls. When a limit is reached, the page says so and when it resets.

Private links and portal sessions are 110+ random bits. A PDF is served only if the reader read that file for that case. No AI call ever sends an Anthropic key.

## Run it

Needs Node 22+ and pnpm.

```
pnpm install
pnpm dev                                    # loads the sample firm, then serves http://localhost:5173
pnpm test                                   # reader, eligibility and web tests
```

Without a key everything already read works, drafts use their templates, and Import says where the key goes. To read new files and draft with AI, create a Nexus service-account key in [Nexus Settings → API Keys](https://nexus.fireworks.ai/settings/api-keys), copy `packages/web/.dev.vars.example` to `packages/web/.dev.vars`, and set `NEXUS_API_KEY` there.

The reader and the rules also run on their own (they take `NEXUS_API_KEY` from the environment or `.env`):

```
pnpm read                                   # read every sample case
pnpm read fixtures/cases/okafor-malik       # read one case
pnpm judge                                  # eligibility check on what was read
pnpm score                                  # compare what was read with the answer keys in fixtures/truth
```

Results are printed and also written to `out/<case>.json`.

**Your own copy on Cloudflare** (Workers Paid):

```
cd packages/web
pnpm exec wrangler d1 create expunction             # put the id in wrangler.jsonc
pnpm exec wrangler r2 bucket create expunction-files
cd ../..
pnpm seed:remote                                    # tables, the sample firm and its documents
pnpm run deploy                                     # "pnpm deploy" is a pnpm command of its own
cd packages/web && pnpm exec wrangler secret put NEXUS_API_KEY
```

## Sample data

53 fictional clients: 45 in `fixtures/cases`, already read for the sample firm, and 8 in `fixtures/inbox`, left unread so a read can be watched live from Import (`fixtures/inbox/EXPECTED.md` has the hand-worked answers). Each client's answer key is in `fixtures/truth`.

Their papers are filled in on real blank forms from the agencies that use them: the DPS CR-43 arrest report, the jail screening form of the Texas Commission on Jail Standards, a county magistrate's warning, and the Office of Court Administration's model judgments and orders (acquittal, deferred adjudication, discharge, conviction). Where no public blank exists (a charging instrument, a DA decline letter, a DPS history), the layout copies real ones. Officer and jail entries are handwritten, then printed, scanned or photographed: skew, toner, stamps, fax headers, pages turned sideways, phone photos, and a few values left unreadable on purpose. The people and officials are invented; real agency and court names are used. Every page carries a small "fictional test document" mark.

```
pnpm fixtures                                # rebuild all 53 folders and answer keys (Python with PyMuPDF, Pillow, reportlab; LibreOffice for the OCA .docx blanks)
pnpm fixtures --check                        # rebuild and compare byte for byte
pnpm forms                                   # download the official filing forms and add their fields
```

The blank forms are downloaded from their sources (listed with checksums in `forms/sources.json` and `forms/case-sources.json`) and are not kept in this repository. TexasLawHelp's terms ask anyone who would profit from their forms to contact Texas Legal Services Center first.
