# Inbox cases: expected answers

These six fictional cases were made overnight and left unread for a check in the morning. The answers
below were worked out by hand from Texas law as the judge encodes it, before any case was run. Treat
any difference between this sheet and the app as something to look into: either the app is wrong or
this sheet is.

Two more cases for the hosted firm's sample inbox (**Alvarez, Sofia** and **Holland, Paige**) were added
on Dec 17, 2026 and left unread for the live import. Their rows are at the bottom of the table.

**Run on Dec 15, 2026 (Import with Nexus Auto):** Bell, Mensah, Cole, Holloway and Ortega's DWI matched
on the first run. Two results didn't, and both were bugs in our code, not misreads by Nexus Auto:

- **Duarte:** the quote check didn't accept "No complaint will be filed…" as proof of "not filed", so the
  decline letter's outcome was set aside.
- **Ortega's possession charge:** the reader never asked a dismissal order for the offense level, offense
  date or filing date, and the judge didn't expand the DPS abbreviation "POSS CS PG 1 < 1G". The charge
  split in two, and limitations were counted from the arrest instead of the filing date.

After both fixes (with tests), all six match this sheet. Ortega's possession date is Feb 7, 2027.

How to check them:

```powershell
pnpm read fixtures/inbox/bell-marcus fixtures/inbox/mensah-kofi fixtures/inbox/duarte-rosa fixtures/inbox/cole-ethan fixtures/inbox/holloway-grace fixtures/inbox/ortega-luis
```

```powershell
pnpm judge
```

You can also use **Import** in the web app, which reads a folder with Nexus Auto and adds it to the library.

The dates below assume today is Tuesday, December 15, 2026. Every scan here is a typed form, so its facts come back
as "confirm (scan)". A case whose only key fact comes from a scan shows as *confirm facts* until
you confirm it.

| Case | Documents | Expected result | Law |
|---|---|---|---|
| **Bell, Marcus** | booking-sheet scan, judgment of acquittal | **Expunction: eligible** since May 10, 2016 (the acquittal date) | Art. 55A.002: acquitted at trial |
| **Mensah, Kofi** | booking-sheet scan, deferred-adjudication order, discharge order | **Nondisclosure: waiting** until Jan 6, 2027. Expunction: not eligible | Gov't Code §411.0725: Class A assault (family violence was not found), so the wait is 2 years from the discharge on Jan 6, 2025. Deferred adjudication rules out expunction |
| **Duarte, Rosa** | arrest-report scan, prosecutor's declination | **Expunction: waiting** until Jan 21, 2027 | Art. 55A.052: no charge was filed for a Class C offense, so the wait is 180 days from the arrest on Jul 25, 2026 |
| **Cole, Ethan** | booking-sheet scan, information, dismissal order | **Expunction: eligible** since Nov 3, 2025 (the dismissal date) | Art. 55A.053: dismissed after pretrial intervention |
| **Holloway, Grace** | judgment of conviction, DPS-history scan | **Not eligible** for either remedy | A felony conviction (state jail forgery) bars both |
| **Ortega, Luis** | DPS-history scan with **two arrests**, DWI deferred order, DWI discharge order, dismissal of a possession charge | **Arrest 1 (DWI):** nondisclosure eligible since Jan 11, 2023, once you confirm BAC under 0.15, no commercial license and no accident. **Arrest 2 (possession):** expunction under the limitations route, **needs review** | Arrest 1: §411.0726, 2 years after the discharge. Arrest 2: dismissed for insufficient evidence, which is not a 55A.053 reason, so art. 55A.054 applies. That route needs the felony limitations period to run (3 years, plus 171 days tolled while the charge was pending, from Sep 12, 2023 to Mar 1, 2024), so the rules give a date near Feb 7, 2027. Felony limitations always go to the lawyer |
| **Alvarez, Sofia** | booking-sheet scan, judgment of acquittal | **Expunction: eligible** since Feb 14, 2024 (the acquittal date) | Art. 55A.002: acquitted at trial |
| **Holland, Paige** | typed booking record, deferred-adjudication order, discharge order | **Nondisclosure: waiting** until Feb 4, 2027. Expunction: not eligible | Gov't Code §411.0725: Class A assault (Penal Code ch. 22, no family violence finding), so the wait is 2 years from the discharge on Feb 4, 2025. Deferred adjudication rules out expunction |

Things these cases test:

- **Bell:** a ten-year-old acquittal, the simplest win.
- **Mensah:** the 2-year wait for §411.0725, and that a deferred order plus a discharge is not a dismissal.
- **Duarte:** the shortest no-charge wait (Class C).
- **Cole:** a dismissal reason that has to match one of 55A.053's listed grounds.
- **Holloway:** a clear "no", so the app has to say so.
- **Ortega:** one person, two arrests and two different remedies, split from one DPS scan.
- **Alvarez:** an acquittal whose only arrest record is a scanned booking sheet; eligible the day of the verdict.
- **Holland:** a listed-chapter misdemeanor on deferred adjudication, still waiting out the 2-year §411.0725 period as of Dec 17, 2026.
