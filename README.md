# Expunction AI

Finds former clients of a Texas criminal-defense firm who can now clear a record, then helps the lawyer reach them and file. Built for the Fireworks Ultra-fast Buildathon (Dec 14–20, 2026). Every AI step runs on Fireworks Nexus Auto.

## Case-document reader (`packages/reader`)

Turns a case folder of PDFs into facts with proof:

1. **Load pages.** Keep each page's text layer. Pages without one are scans, rendered to an image.
2. **Classify each page** (booking sheet, information, dismissal order, DPS history, …) and group pages into documents.
3. **Extract facts** per document type. Each fact has a value, the page it's on, and the exact quote that shows it.
4. **Check every quote in code.**
   - *verified*: the quote is on the page's text layer and backs the value.
   - *confirm (scan)*: read from a scan, so the lawyer confirms it.
   - *unverified*: the quote is missing or doesn't back the value. Never used for eligibility.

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

The lawyer's dashboard, in the approved lavender design. It reads `out/<case>.json` and runs the eligibility check on every request, in about 2 ms with no AI calls.

- **Home:** who is eligible now, who becomes eligible in the next 90 days, what needs the lawyer, and every AI step with the model that ran it.
- **Case library:** every client with their best result, filtered by status. **Run check** judges them all again.
- **Case page:** each arrest and charge, with each remedy's status, rule, reasons and eligible-on date. It also shows what to check before filing, any question of law, and every fact used with its quote. A link opens the source PDF at the page.
- **Confirm facts read from scans** with one click. The result updates at once.
- **Demo clock:** judge the cases as of another day, to watch a waiting period end.

Confirmations last only until the page reloads. Saving them needs storage, which isn't built yet. Outreach, leads, petitions and the court tracker show as *Soon* in the sidebar.

The server listens on 127.0.0.1 only. It serves a PDF only if the reader read that file for that case.

## Run it

Needs Node 22+, pnpm, and a Nexus service-account key. Create the key in [Nexus Settings → API Keys](https://nexus.fireworks.ai/settings/api-keys). Then set `NEXUS_API_KEY` in your environment or in `.env` (see `.env.example`).

```
pnpm install
pnpm test                                   # quote-checking and eligibility tests
pnpm read                                   # read every sample case
pnpm read fixtures/cases/okafor-malik       # read one case
pnpm judge                                  # eligibility check on what was read
pnpm web                                    # dashboard at http://localhost:5180
```

Results are printed and also written to `out/<case>.json`.

## Sample data

`fixtures/cases` holds four fictional clients. `python fixtures/make_fixtures.py` rebuilds them (needs reportlab, PyMuPDF and Pillow). Every page is marked as a fictional test document. The script writes the same bytes on every run.

| Case | What it covers |
|---|---|
| okafor-malik | Theft dismissed. Typed court papers plus a scanned booking sheet and DPS history |
| ferreira-sam | Deferred adjudication, then discharge (nondisclosure path) |
| sato-hana | One arrest, two charges: one convicted, one dismissed |
| raman-priya | Arrested, then the DA declined to file. Becomes eligible on 2026-12-18 |
