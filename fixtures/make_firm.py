"""The fictional Quintavalle Defense Law firm: its client intake sheet, the answer-key writer, and the
expected result for each firm client (a mirror of the judge's rules).

Data lives in firm_clients.py; make_cases.py builds every client's folder and answer key. Every person,
cause number, booking number and event is invented, and every PDF page carries the FICTIONAL footer.

Run:  python fixtures/make_firm.py   (rebuilds only the firm clients' folders and answer keys)
"""
import calendar
import json
import os
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))

from reportlab.lib.pagesizes import letter  # noqa: E402
from reportlab.pdfgen import canvas  # noqa: E402

HERE = os.path.dirname(os.path.abspath(__file__))
FOOTER = 'FICTIONAL TEST DOCUMENT - Expunction AI sample data - not a real record'
FIRM = 'Quintavalle Defense Law (fictional)'
W, H = letter
AS_OF = '2026-12-17'

MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July',
          'August', 'September', 'October', 'November', 'December']
FELONY = {'capital', 'felony_1', 'felony_2', 'felony_3', 'state_jail'}
LEVEL_LABEL = {
    'capital': 'Capital Felony', 'felony_1': 'First-Degree Felony', 'felony_2': 'Second-Degree Felony',
    'felony_3': 'Third-Degree Felony', 'state_jail': 'State Jail Felony',
    'class_a': 'Class A Misdemeanor', 'class_b': 'Class B Misdemeanor', 'class_c': 'Class C Misdemeanor',
}
LISTED_CHAPTERS = {'20', '21', '22', '25', '42', '43', '46'}


# ---------- shared intake sheet (imported by make_fixtures.py, make_inbox.py, make_hard.py) ----------

def _mmddyyyy(iso):
    y, m, d = iso.split('-')
    return '%s/%s/%s' % (m, d, y)


def intake_sheet_pdf(path, name, dob, sex, race, dl, ssn, address):
    """One-page typed CLIENT INTAKE form for the sample firm."""
    c = canvas.Canvas(path, pagesize=letter, invariant=1)
    c.setTitle(os.path.basename(path))
    y = H - 72
    c.setFont('Times-Bold', 15)
    c.drawCentredString(W / 2, y, 'CLIENT INTAKE')
    y -= 20
    c.setFont('Times-Roman', 12)
    c.drawCentredString(W / 2, y, FIRM)
    y -= 12
    c.line(72, y, W - 72, y)
    y -= 34
    rows = [
        ('Name', name),
        ('Date of birth', _mmddyyyy(dob)),
        ('Sex', sex.title()),
        ('Race', race),
        ("Driver's license (Texas)", dl),
        ('Social Security No.', ssn),
        ('Address at the time of the arrest', address),
    ]
    for label, value in rows:
        c.setFont('Times-Bold', 11)
        c.drawString(72, y, label + ':')
        c.setFont('Times-Roman', 11)
        c.drawString(270, y, value)
        c.line(270, y - 5, 540, y - 5)
        y -= 34
    c.setFont('Helvetica', 7.5)
    c.drawCentredString(W / 2, 36, FOOTER)
    c.showPage()
    c.save()


def intake_facts(file, client):
    return [
        {'file': file, 'docType': 'intake_sheet', 'field': 'sex', 'value': client['sex']},
        {'file': file, 'docType': 'intake_sheet', 'field': 'race', 'value': client['race']},
        {'file': file, 'docType': 'intake_sheet', 'field': 'dl_number', 'value': client['dl']},
        {'file': file, 'docType': 'intake_sheet', 'field': 'ssn', 'value': client['ssn']},
        {'file': file, 'docType': 'intake_sheet', 'field': 'address_at_arrest', 'value': client['address']},
    ]


def write_truth(path, key):
    with open(path, 'w', encoding='utf-8', newline='\n') as f:
        json.dump(key, f, indent=2, ensure_ascii=False)
        f.write('\n')


# ---------- date math (same as packages/judge/src/dates.ts) ----------

def _parse(iso):
    return tuple(int(x) for x in iso.split('-'))


def add_days(iso, n):
    from datetime import date, timedelta
    return (date.fromisoformat(iso) + timedelta(days=n)).isoformat()


def add_months(iso, n):
    y, m, d = _parse(iso)
    idx = y * 12 + (m - 1) + n
    yy, mm = divmod(idx, 12)
    mm += 1
    last = calendar.monthrange(yy, mm)[1]
    return '%04d-%02d-%02d' % (yy, mm, min(d, last))


def add_years(iso, n):
    return add_months(iso, 12 * n)


def days_between(a, b):
    from datetime import date
    return (date.fromisoformat(b) - date.fromisoformat(a)).days


def long_date(iso):
    y, m, d = _parse(iso)
    return '%s %d, %d' % (MONTHS[m - 1], d, y)


def parse_statute(text):
    """Mirror of packages/judge/src/offense.ts parseStatute."""
    import re
    if not text:
        return None
    m = re.search(r'(\d+[A-Z]?)\.(\d+[A-Z]?)', text, re.I)
    if not m:
        return None
    if re.search(r'penal|\bp\.?\s?c\.?\b', text, re.I):
        code = 'PC'
    elif re.search(r'health|\bh\.?\s*&\s?s\b|\bhsc\b', text, re.I):
        code = 'HSC'
    else:
        code = 'other'
    return {'code': code, 'section': ('%s.%s' % (m.group(1), m.group(2))).upper(), 'chapter': m.group(1).upper()}


# ---------- expected result (mirror of the judge's rules) ----------

def expected_result(client):
    r = client['route']
    a = client['arrest']
    o = a['outcome']
    level = a['level']

    def status(on):
        return 'eligible' if on <= AS_OF else 'waiting'

    if r == 'acquitted':
        on = o['disposition_date']
        return {'status': status(on), 'remedy': 'expunction', 'eligibleOn': on, 'rule': '55A.002'}, on
    if r == 'no_charge':
        if level in FELONY:
            on = add_years(a['date'], 3)
        elif level == 'class_c':
            on = add_days(a['date'], 180)
        else:
            on = add_years(a['date'], 1)
        return {'status': status(on), 'remedy': 'expunction', 'eligibleOn': on, 'rule': '55A.052'}, on
    if r == 'dismissed_grounds':
        on = o['dismissal_date']
        return {'status': status(on), 'remedy': 'expunction', 'eligibleOn': on, 'rule': '55A.053'}, on
    if r == 'dismissed_other':
        years = 3 if level in FELONY else 2
        paused = days_between(a['filing_date'], o['dismissal_date'])
        on = add_days(add_years(a['offense_date'], years), paused + 1)
        # Felony limitations depend on the offense, so the judge always sends that route to review.
        st = 'needs_review' if level in FELONY else status(on)
        return {'status': st, 'remedy': 'expunction', 'eligibleOn': on, 'rule': '55A.054'}, on
    if r == 'deferred_misdemeanor':
        st = parse_statute(a['statute'])
        if st and st['code'] == 'PC' and st['chapter'] in LISTED_CHAPTERS:
            on = add_years(o['discharge_date'], 2)
            return {'status': status(on), 'remedy': 'nondisclosure', 'eligibleOn': on, 'rule': '411.0725'}, on
        on = max(o['discharge_date'], add_days(o['plea_date'], 180))
        return {'status': status(on), 'remedy': 'nondisclosure', 'eligibleOn': on, 'rule': '411.072'}, on
    if r == 'deferred_felony':
        on = add_years(o['discharge_date'], 5)
        return {'status': status(on), 'remedy': 'nondisclosure', 'eligibleOn': on, 'rule': '411.0725'}, on
    if r == 'deferred_dwi':
        on = add_years(o['discharge_date'], 2)
        return {'status': status(on), 'remedy': 'nondisclosure', 'eligibleOn': on, 'rule': '411.0726'}, on
    if r == 'conviction_misdemeanor':
        on = add_years(o['judgment_date'], 2)
        return {'status': status(on), 'remedy': 'nondisclosure', 'eligibleOn': on, 'rule': '411.0735'}, on
    if r == 'barred_nondisclosure':
        return {'status': 'not_eligible', 'remedy': 'expunction', 'eligibleOn': None, 'rule': '55A.051'}, None
    if r == 'felony_conviction':
        return {'status': 'not_eligible', 'remedy': 'expunction', 'eligibleOn': None, 'rule': '55A.051'}, None
    if r == 'missing_outcome':
        return {'status': 'missing_facts', 'remedy': 'expunction', 'eligibleOn': None, 'rule': '55A.051'}, None
    raise ValueError('unknown route %r' % r)


def expected_sentence(client, res, on):
    r = client['route']
    a = client['arrest']
    o = a['outcome']
    when = ('eligible since %s' % on) if res['status'] == 'eligible' else ('eligible on %s' % on)
    if res['status'] == 'needs_review':
        when = 'needs review; the rules give %s' % on
    if r == 'acquitted':
        return 'Expunction %s: acquitted at trial (art. 55A.002).' % when
    if r == 'no_charge':
        return 'Expunction %s: no charge was filed after the arrest on %s (art. 55A.052).' % (when, a['date'])
    if r == 'dismissed_grounds':
        return 'Expunction %s: dismissed because %s (art. 55A.053).' % (when, o['dismissal_reason'])
    if r == 'dismissed_other':
        return 'Expunction %s: dismissed for a reason art. 55A.053 does not list, and limitations ran (art. 55A.054).' % when
    if r == 'deferred_misdemeanor':
        if res['rule'] == '411.072':
            return 'Nondisclosure %s: nonviolent misdemeanor on deferred adjudication, discharged %s (Gov\'t Code § 411.072).' % (when, o['discharge_date'])
        return 'Nondisclosure %s: deferred adjudication for a listed misdemeanor, discharged %s, two years after discharge (Gov\'t Code § 411.0725).' % (when, o['discharge_date'])
    if r == 'deferred_felony':
        return 'Nondisclosure %s: felony deferred adjudication discharged %s, five years after discharge (Gov\'t Code § 411.0725).' % (when, o['discharge_date'])
    if r == 'deferred_dwi':
        return 'Nondisclosure %s: DWI deferred adjudication discharged %s, two years after discharge (Gov\'t Code § 411.0726).' % (when, o['discharge_date'])
    if r == 'conviction_misdemeanor':
        return 'Nondisclosure %s: misdemeanor conviction on %s, two years after the conviction (Gov\'t Code § 411.0735).' % (when, o['judgment_date'])
    if r == 'barred_nondisclosure':
        return 'Not eligible for either remedy: deferred adjudication bars expunction, and the offense is on the § 411.074(b) list that bars nondisclosure.'
    if r == 'felony_conviction':
        return 'Not eligible for either remedy: a felony conviction bars expunction and nondisclosure.'
    if r == 'missing_outcome':
        return 'Missing facts: the file has only the arrest papers and the charging instrument, so how the charge ended is unknown.'
    raise ValueError(r)


if __name__ == '__main__':
    from firm_clients import CLIENTS
    from make_cases import main
    main([c['id'] for c in CLIENTS])
