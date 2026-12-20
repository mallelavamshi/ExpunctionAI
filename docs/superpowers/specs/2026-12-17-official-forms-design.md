# Official forms, a general reader, uploads and real-form case files

Asked by Vamshi on 2026-12-17: "our platform is supposed to fill the gathered client data in to the appropriate fillable pdf fields. that's the automation that we need"; case documents must be "real original pdf/templates/docs downloaded from official sources" filled with made-up data, handwritten and scanned; and the reader "should be able to parse/understand any kind of documents … even if the judge uploads an illegible arrest report and jail entry". Documents with no public blank copy a real published layout (his choice A).

## Constraints

- Every person, number and case stays fictional (SSNs in area 000, client mail at client-mail.test). Every generated page carries a small "FICTIONAL TEST DOCUMENT" mark. Officials named on generated papers (judges, clerks, officers, prosecutors) are fictional; real agency and court names are fine.
- The repo never holds the downloaded blanks: `forms/sources.json` lists each form's URL and sha256, `pnpm forms` downloads them into `forms/blank/` (git-ignored). TexasLawHelp.org asks that no one profit from its forms; commercial use needs Texas Legal Services Center's permission. Every filled TexasLawHelp form keeps its © line.
- No word "demo" in user-facing text; no button that does nothing; AI calls never carry an Anthropic key.

## Stage 1: the app fills the official forms

Forms (see `forms/sources.json`):

| Result | Petition | Order | Also |
|---|---|---|---|
| Expunction, charges not filed / no-billed (55A.052) | CV-EXPU-100 | CRT-ACR-201 | CRT-ACR-103 for more arrests; CRT-Expu-110 notice |
| Expunction, dismissed (55A.053, 55A.054) | CRT-ACR-101 | CRT-ACR-202 (CRT-ACR-203 when other arrests had no charges) | CRT-ACR-104; CRT-Expu-110 |
| Expunction, acquitted (55A.002) | Firm's own fillable petition, same sections as CRT-ACR-101, acquittal grounds | Firm's own fillable order, same sections as CRT-ACR-202 | CRT-Expu-110 |
| Nondisclosure 411.072 | OCA model letter (from the instructions PDF), fields added | OCA 411.072 order, fields added | |
| Nondisclosure 411.0725 / 411.073 / 411.0735 | OCA petition for that section | OCA shared order | |
| Nondisclosure 411.0726 | OCA petition | OCA 411.0726 (DWI) order | |
| Nondisclosure 411.0736 | OCA petition | OCA 411.0736 order | |

No statewide or TexasLawHelp acquittal form exists; Dallas County's clerk form covers acquittals but its caption is printed for Dallas County, so the firm drafts its own, labelled as the firm's.

The packet for a petition is one PDF: petition, extra-arrest exhibit if needed, notice of hearing (expunctions), proposed order, then exhibits: the actual pages of the disposition document(s) the reader found (dismissal order, judgment, discharge), copied from the case file. Fields are filled from the facts (verified or confirmed only), the identity facts, the firm directory of agency addresses and e-mails, and the firm. A value the facts don't give stays empty and is listed for the lawyer; the "I do not have a …" boxes are never ticked by guess. The cause and court numbers are the clerk's. The lawyer can change any field in the app; the packet re-renders. Proofread keeps working on a plain-text rendering of the filled values.

## Stage 2: a reader for any document

- Classification gives each document a free-text title (what the paper calls itself) and the closest role the rules use (the existing document types, with broader meanings: `booking_sheet` = any record made at arrest or jail intake: booking sheet, arrest report, probable-cause affidavit, jail screening, magistrate's warning, bond).
- Extraction asks for every field the document states, from the whole field list, not a per-type list. New fields: `sid`, `trn` (DPS tracking incident number), `aliases`.
- Each fact says how legible its source was. Illegible facts are kept with no value, marked for the lawyer to type in from the page; never guessed. A page read sideways or upside down is turned and read again.
- Image files (JPG, PNG) are read like scanned pages.

## Stage 3: uploads

Import takes uploaded files (PDF, JPG, PNG; a folder or several files for one client). The browser prepares each page (text layer and image) with pdf.js, in the same shape as the reader's prepared pages, and sends them; the Worker stores them in R2 for that workspace and reads them like any import. Limits stay: imports per workspace, per network and per site.

## Stage 4: case files from official blanks and real layouts

Official blanks where they exist (OCA standardized felony judgment forms: acquittal, deferred adjudication, discharge, conviction; Texas Commission on Jail Standards intake screening; an Article 15.17 magistrate's warning), and copies of real published layouts for booking sheets, arrest reports, DPS criminal-history printouts, charging instruments, dismissal orders, DA decline letters and dockets. Officers' and jail papers are handwritten and scanned (image-only); court papers are e-filed PDFs with a text layer, signatures and stamps. All 45 firm clients and the 8 unread Import clients get new folders; then every folder is read again, the firm's history replayed, the sample firm reloaded and the site redeployed.
