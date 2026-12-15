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

Every call sends `model: "auto"` to Nexus and records which model served it. The reader never sends an Anthropic key, so case documents stay on Fireworks-hosted open models.

## Run it

Needs Node 22+, pnpm, and a Nexus service-account key. Create the key in [Nexus Settings → API Keys](https://nexus.fireworks.ai/settings/api-keys). Then set `NEXUS_API_KEY` in your environment or in `.env` (see `.env.example`).

```
pnpm install
pnpm test                                   # quote-checking tests
pnpm read                                   # read every sample case
pnpm read fixtures/cases/okafor-malik       # read one case
```

Results are printed and also written to `out/<case>.json`.

## Sample data

`fixtures/cases` holds three fictional clients. `python fixtures/make_fixtures.py` rebuilds them (needs reportlab, PyMuPDF and Pillow). Every page is marked as a fictional test document.

| Case | What it covers |
|---|---|
| okafor-malik | Theft dismissed. Typed court papers plus a scanned booking sheet and DPS history |
| ferreira-sam | Deferred adjudication, then discharge (nondisclosure path) |
| sato-hana | One arrest, two charges: one convicted, one dismissed |
