"""Render the fictional Quintavalle Defense Law client files and answer keys.

Data lives in firm_clients.py. Every person, cause number, booking number and
event is invented, and every PDF page carries the FICTIONAL footer.

Run:  python fixtures/make_firm.py            (writes fixtures/<folder>/<id>/ and fixtures/truth/)
      python fixtures/make_firm.py --check    (writes nothing; verifies the files on disk)

Output is deterministic: same bytes on every run.
"""
import calendar
import hashlib
import json
import os
import sys
import tempfile

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))

from reportlab.lib.pagesizes import letter  # noqa: E402
from reportlab.pdfgen import canvas  # noqa: E402

from firm_clients import CLIENTS  # noqa: E402

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = HERE
TRUTH = os.path.join(HERE, 'truth')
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
        return 'Missing facts: the file has only the booking sheet and charging instrument, so how the charge ended is unknown.'
    raise ValueError(r)


# ---------- documents ----------

def _seed(text):
    return int(hashlib.sha1(text.encode('utf-8')).hexdigest()[:8], 16) % 100000


def _last_first(name):
    parts = name.split()
    return '%s, %s' % (parts[-1].upper(), ' '.join(parts[:-1]).upper())


def _race_initial(race):
    return {'White': 'W', 'Black': 'B', 'Hispanic': 'H', 'Asian': 'A'}.get(race, race[:1].upper())


def _release_line(iso):
    return '%s - SURETY BOND' % _mmddyyyy(iso)


def _booking_title(a):
    if 'Sheriff' in a['agency']:
        return '%s COUNTY SHERIFF - BOOKING SHEET (FICTIONAL)' % a['county'].upper()
    return 'POLICE DEPT - BOOKING SHEET (FICTIONAL)'


def _wrapped_rows(label, value, width=44):
    """A long value goes on more than one row, as on a paper booking form (the scan has no room past ~47 characters)."""
    from make_fixtures import wrap
    parts = wrap(value, width) or ['']
    return [(label, parts[0])] + [('', part) for part in parts[1:]]


def _write_booking(d, client, helpers):
    from make_fixtures import typed_pdf, scan_image, scanned_pdf
    a = client['arrest']
    path = os.path.join(d, 'booking-sheet.pdf')
    title = _booking_title(a)
    if client['scanned']:
        rows = [
            ('BOOKING NO', a['booking']),
            ('NAME', _last_first(client['name'])),
            ('DOB', _mmddyyyy(client['dob'])),
            ('SEX / RACE', '%s / %s' % (client['sex'][0].upper(), _race_initial(client['race']))),
            ('ARREST DATE', _mmddyyyy(a['date'])),
            ('ARREST TIME', '14:25'),
            ('ARRESTING AGENCY', a['agency'].upper()),
            *_wrapped_rows('CHARGE', a['offense'].upper()),
            ('LEVEL', LEVEL_LABEL[a['level']].upper()),
            ('RELEASE', _release_line(a['date'])),
        ]
        png = scan_image(title, rows, seed=_seed(client['id'] + ':booking'))
        scanned_pdf(path, [png])
    else:
        typed_pdf(path, [[
            ('centerb', title),
            ('gap', ''),
            ('line', 'Booking Number: %s' % a['booking']),
            ('line', 'Name: %s' % _last_first(client['name'])),
            ('line', 'Date of Birth: %s' % _mmddyyyy(client['dob'])),
            ('line', 'Sex / Race: %s / %s' % (client['sex'].title(), client['race'])),
            ('line', 'Arrest Date: %s' % _mmddyyyy(a['date'])),
            ('line', 'Arresting Agency: %s' % a['agency']),
            ('line', 'Charge: %s' % a['offense']),
            ('line', 'Level: %s' % LEVEL_LABEL[a['level']]),
            ('line', 'Release: %s - Surety Bond' % _mmddyyyy(a['date'])),
        ]])


def _charging_text(a, name):
    court = a['court']
    return ('In the name and by the authority of the State of Texas: The undersigned Assistant District Attorney of '
            '%s County, Texas, presents in the %s of %s County, Texas, that in %s County, Texas, %s, hereafter '
            'styled the Defendant, heretofore on or about %s, did then and there commit the offense of %s.' %
            (a['county'], court, a['county'], a['county'], name.upper(), long_date(a['offense_date']), a['offense']))


def _write_charging(d, client, helpers):
    from make_fixtures import typed_pdf, caption
    a = client['arrest']
    if not a['filing_date']:
        return None
    felony = a['level'] in FELONY_LEVELS
    fname = 'indictment.pdf' if felony else 'information.pdf'
    title = 'INDICTMENT' if felony else 'INFORMATION'
    para = _charging_text(a, client['name'])
    if felony:
        para = ('The Grand Jury of %s County, Texas, duly organized and impaneled, presents in the %s of %s County, '
                'Texas, that %s, hereafter styled the Defendant, heretofore on or about %s, did then and there commit '
                'the offense of %s.' %
                (a['county'], a['court'], a['county'], client['name'].upper(), long_date(a['offense_date']), a['offense']))
    typed_pdf(os.path.join(d, fname), [caption(a['cause'], a['court'], a['county'], client['name']) + [
        ('centerb', title),
        ('gap', ''),
        ('para', para),
        ('line', 'Offense: %s' % a['offense']),
        ('line', 'Statute: %s' % a['statute']),
        ('line', 'Degree of Offense: %s' % LEVEL_LABEL[a['level']]),
        ('line', 'Date of Offense: %s' % long_date(a['offense_date'])),
        ('line', 'Filed: %s' % long_date(a['filing_date'])),
        ('sign', 'Assistant District Attorney (fictional)'),
    ]])
    return fname


FELONY_LEVELS = FELONY


def _write_acquittal(d, client, helpers):
    from make_fixtures import typed_pdf, caption
    a = client['arrest']
    o = a['outcome']
    fname = 'judgment-of-acquittal.pdf'
    typed_pdf(os.path.join(d, fname), [
        caption(a['cause'], a['court'], a['county'], client['name']) + [
            ('centerb', 'JUDGMENT OF ACQUITTAL'),
            ('gap', ''),
            ('para', 'On %s, this cause was called for trial. The State appeared by her Assistant District Attorney and '
                     'the Defendant, %s, appeared in person with counsel. The Defendant was charged by information '
                     'filed %s with the offense of %s, a %s, alleged to have been committed on or about %s. A jury was '
                     'selected, heard the evidence and returned a verdict of NOT GUILTY.' %
                     (long_date(o['disposition_date']), client['name'], long_date(a['filing_date']), a['offense'],
                      LEVEL_LABEL[a['level']].lower(), long_date(a['offense_date']))),
            ('para', 'IT IS THEREFORE ORDERED, ADJUDGED AND DECREED that the Defendant is ACQUITTED of the offense '
                     'charged and is discharged.'),
            ('line', 'SIGNED on %s.' % long_date(o['disposition_date'])),
            ('sign', 'Judge Presiding (fictional)'),
        ],
    ])
    return [fname]


def _write_decline(d, client, helpers):
    from make_fixtures import typed_pdf
    a = client['arrest']
    o = a['outcome']
    fname = 'da-decline-letter.pdf'
    typed_pdf(os.path.join(d, fname), [[
        ('centerb', 'OFFICE OF THE DISTRICT ATTORNEY (FICTIONAL)'),
        ('center', '%s County, Texas - Intake Division' % a['county']),
        ('gap', ''),
        ('line', long_date(o['decline_date'])),
        ('gap', ''),
        ('line', 'Re: %s' % client['name']),
        ('line', 'Arrest date: %s' % long_date(a['date'])),
        ('line', 'Arresting agency: %s' % a['agency']),
        ('line', 'Offense referred: %s (%s)' % (a['offense'], LEVEL_LABEL[a['level']])),
        ('gap', ''),
        ('centerb', 'NOTICE OF CHARGE REFUSAL'),
        ('gap', ''),
        ('para', 'After review of the offense report submitted by the %s, this office has declined to file charges '
                 'against %s for the offense referred above. No information will be filed based on this arrest.' %
                 (a['agency'], client['name'])),
        ('sign', 'Assistant District Attorney (fictional)'),
    ]])
    return [fname]


def _write_dismissal(d, client, helpers):
    from make_fixtures import typed_pdf, caption
    a = client['arrest']
    o = a['outcome']
    fname = 'order-of-dismissal.pdf'
    filed_label = 'Indictment filed' if a['level'] in FELONY else 'Information filed'
    typed_pdf(os.path.join(d, fname), [
        caption(a['cause'], a['court'], a['county'], client['name']) + [
            ('centerb', 'ORDER OF DISMISSAL'),
            ('gap', ''),
            ('line', 'Offense: %s' % a['offense']),
            ('line', 'Statute: %s' % a['statute']),
            ('line', 'Degree of Offense: %s' % LEVEL_LABEL[a['level']]),
            ('line', 'Date of Offense: %s' % long_date(a['offense_date'])),
            ('line', '%s: %s' % (filed_label, long_date(a['filing_date']))),
            ('gap', ''),
            ('para', 'On %s, the State moved to dismiss this cause for the following reason: %s. The motion is '
                     'GRANTED and this cause is DISMISSED.' % (long_date(o['dismissal_date']), o['dismissal_reason'])),
            ('line', 'SIGNED on %s.' % long_date(o['dismissal_date'])),
            ('sign', 'Judge Presiding (fictional)'),
        ],
    ])
    return [fname]


def _write_deferred(d, client, helpers):
    from make_fixtures import typed_pdf, caption
    a = client['arrest']
    o = a['outcome']
    f1 = 'order-of-deferred-adjudication.pdf'
    f2 = 'order-of-discharge.pdf'
    typed_pdf(os.path.join(d, f1), [
        caption(a['cause'], a['court'], a['county'], client['name']) + [
            ('centerb', 'ORDER OF DEFERRED ADJUDICATION'),
            ('gap', ''),
            ('line', 'Offense: %s' % a['offense']),
            ('line', 'Statute: %s' % a['statute']),
            ('line', 'Degree of Offense: %s' % LEVEL_LABEL[a['level']]),
            ('line', 'Date of Offense: %s' % long_date(a['offense_date'])),
            ('line', 'Plea: %s' % o['plea']),
            ('line', 'Date of Order: %s' % long_date(o['plea_date'])),
            ('line', 'Period of Community Supervision: %s' % o['supervision_period']),
            ('gap', ''),
            ('para', "The Court, having heard the plea of %s, finds that the evidence substantiates the Defendant's "
                     'guilt but defers further proceedings without entering an adjudication of guilt, and places the '
                     'Defendant on community supervision for %s.' % (o['plea'].lower(), o['supervision_period'])),
            ('line', 'SIGNED on %s.' % long_date(o['plea_date'])),
            ('sign', 'Judge Presiding (fictional)'),
        ],
    ])
    typed_pdf(os.path.join(d, f2), [
        caption(a['cause'], a['court'], a['county'], client['name']) + [
            ('centerb', 'ORDER OF DISCHARGE AND DISMISSAL'),
            ('gap', ''),
            ('para', 'The Defendant, %s, having satisfactorily completed the period of community supervision imposed '
                     'on %s for the offense of %s, is hereby discharged, and the proceedings against the Defendant '
                     'are DISMISSED under Article 42A.111, Code of Criminal Procedure.' %
                     (client['name'], long_date(o['plea_date']), a['offense'])),
            ('line', 'SIGNED on %s.' % long_date(o['discharge_date'])),
            ('sign', 'Judge Presiding (fictional)'),
        ],
    ])
    return [f1, f2]


def _write_conviction(d, client, helpers):
    from make_fixtures import typed_pdf, caption
    a = client['arrest']
    o = a['outcome']
    fname = 'judgment-of-conviction.pdf'
    typed_pdf(os.path.join(d, fname), [
        caption(a['cause'], a['court'], a['county'], client['name']) + [
            ('centerb', 'JUDGMENT OF CONVICTION BY COURT - WAIVER OF JURY TRIAL'),
            ('gap', ''),
            ('line', 'Offense: %s' % a['offense']),
            ('line', 'Statute: %s' % a['statute']),
            ('line', 'Degree: %s' % LEVEL_LABEL[a['level']]),
            ('line', 'Date of Offense: %s' % long_date(a['offense_date'])),
            ('line', 'Plea: %s' % o['plea']),
            ('line', 'Date Judgment Entered: %s' % long_date(o['judgment_date'])),
            ('line', 'Punishment: %s' % o['sentence']),
            ('gap', ''),
            ('para', 'The Court, having heard the plea of %s and the evidence, finds the Defendant, %s, GUILTY of the '
                     'offense indicated above and assesses punishment as indicated above.' %
                     (o['plea'].lower(), client['name'])),
            ('line', 'SIGNED on %s.' % long_date(o['judgment_date'])),
            ('sign', 'Judge Presiding (fictional)'),
        ],
    ])
    return [fname]


# ---------- answer key facts ----------

def _doc_facts(file, doc_type, rows):
    out = []
    for k, v in rows:
        out.append({'file': file, 'docType': doc_type, 'field': k, 'value': v})
    return out


def _case_facts(client):
    a = client['arrest']
    return [('person_name', client['name']), ('cause_number', a['cause']),
            ('court', a['court']), ('county', a['county'])]


def _build_client(client, root):
    """Render one client into root/<folder>/<id>/ and write root/truth/<id>.json."""
    d = os.path.join(root, client['folder'], client['id'])
    os.makedirs(d, exist_ok=True)
    os.makedirs(os.path.join(root, 'truth'), exist_ok=True)
    a = client['arrest']
    o = a['outcome']
    route = client['route']

    documents = []
    facts = []

    # 1. booking sheet
    _write_booking(d, client, None)
    documents.append({'file': 'booking-sheet.pdf', 'pages': [1], 'docType': 'booking_sheet'})
    facts += _doc_facts('booking-sheet.pdf', 'booking_sheet', [
        ('person_name', client['name']), ('date_of_birth', client['dob']), ('arrest_date', a['date']),
        ('arresting_agency', a['agency']), ('booking_number', a['booking']),
        ('offense', a['offense']), ('offense_level', a['level'])])

    # 2. charging instrument (when a charge was filed)
    charge_file = _write_charging(d, client, None)
    if charge_file:
        documents.append({'file': charge_file, 'pages': [1], 'docType': 'charging_instrument'})
        facts += _doc_facts(charge_file, 'charging_instrument', _case_facts(client) + [
            ('offense', a['offense']), ('statute', a['statute']), ('offense_level', a['level']),
            ('offense_date', a['offense_date']), ('filing_date', a['filing_date'])])

    # 3. outcome documents
    if route == 'acquitted':
        for f in _write_acquittal(d, client, None):
            documents.append({'file': f, 'pages': [1], 'docType': 'acquittal_judgment'})
            facts += _doc_facts(f, 'acquittal_judgment', _case_facts(client) + [
                ('offense', a['offense']), ('disposition', 'acquitted'),
                ('disposition_date', o['disposition_date'])])
    elif route == 'no_charge':
        for f in _write_decline(d, client, None):
            documents.append({'file': f, 'pages': [1], 'docType': 'charge_declined'})
            facts += _doc_facts(f, 'charge_declined', [
                ('person_name', client['name']), ('arrest_date', a['date']),
                ('arresting_agency', a['agency']), ('county', a['county']),
                ('offense', a['offense']), ('offense_level', a['level']),
                ('disposition', 'not_filed'), ('disposition_date', o['decline_date'])])
    elif route in ('dismissed_grounds', 'dismissed_other'):
        for f in _write_dismissal(d, client, None):
            documents.append({'file': f, 'pages': [1], 'docType': 'dismissal_order'})
            facts += _doc_facts(f, 'dismissal_order', _case_facts(client) + [
                ('offense', a['offense']), ('statute', a['statute']), ('offense_level', a['level']),
                ('offense_date', a['offense_date']), ('filing_date', a['filing_date']),
                ('disposition', 'dismissed'), ('disposition_date', o['dismissal_date']),
                ('dismissal_reason', o['dismissal_reason'])])
    elif route in ('deferred_misdemeanor', 'deferred_felony', 'deferred_dwi', 'barred_nondisclosure'):
        f1, f2 = _write_deferred(d, client, None)
        documents.append({'file': f1, 'pages': [1], 'docType': 'deferred_adjudication_order'})
        facts += _doc_facts(f1, 'deferred_adjudication_order', _case_facts(client) + [
            ('offense', a['offense']), ('statute', a['statute']), ('offense_level', a['level']),
            ('offense_date', a['offense_date']), ('plea', o['plea']), ('plea_date', o['plea_date']),
            ('supervision_period', o['supervision_period']),
            ('disposition', 'deferred_adjudication'), ('disposition_date', o['plea_date'])])
        documents.append({'file': f2, 'pages': [1], 'docType': 'discharge_order'})
        facts += _doc_facts(f2, 'discharge_order', _case_facts(client) + [
            ('offense', a['offense']), ('disposition', 'discharged'),
            ('disposition_date', o['discharge_date'])])
    elif route in ('conviction_misdemeanor', 'felony_conviction'):
        for f in _write_conviction(d, client, None):
            documents.append({'file': f, 'pages': [1], 'docType': 'judgment_of_conviction'})
            facts += _doc_facts(f, 'judgment_of_conviction', _case_facts(client) + [
                ('offense', a['offense']), ('statute', a['statute']), ('offense_level', a['level']),
                ('offense_date', a['offense_date']), ('plea', o['plea']),
                ('disposition', 'convicted'), ('disposition_date', o['judgment_date']),
                ('sentence', o['sentence'])])
    elif route == 'missing_outcome':
        pass
    else:
        raise ValueError('unknown route %r' % route)

    # 4. intake sheet
    intake_sheet_pdf(os.path.join(d, 'intake-sheet.pdf'), client['name'], client['dob'],
                     client['sex'], client['race'], client['dl'], client['ssn'], client['address'])
    documents.append({'file': 'intake-sheet.pdf', 'pages': [1], 'docType': 'intake_sheet'})
    facts += intake_facts('intake-sheet.pdf', client)

    res, on = expected_result(client)
    note = '%s client %s (%s): %s' % (FIRM, client['name'], client['id'], client['route'].replace('_', ' '))
    key = {
        'caseId': client['id'],
        'note': note,
        'expected': expected_sentence(client, res, on),
        'documents': documents,
        'facts': facts,
        'expectedResult': res,
    }
    write_truth(os.path.join(root, 'truth', client['id'] + '.json'), key)


def _render_new_clients(root):
    for client in CLIENTS:
        _build_client(client, root)


# ---------- --check ----------

def _visible_text_layer(page):
    """True when the page has a visible typed text layer (not an invisible OCR layer)."""
    try:
        trace = page.get_texttrace()
    except Exception:
        return bool(page.get_text().strip())
    if not trace:
        return False
    return any(span.get('type', 0) != 3 for span in trace)


def _pdf_files():
    for base in ('cases', 'inbox'):
        root = os.path.join(ROOT, base)
        if not os.path.isdir(root):
            continue
        for cid in sorted(os.listdir(root)):
            d = os.path.join(root, cid)
            if not os.path.isdir(d):
                continue
            for f in sorted(os.listdir(d)):
                if f.lower().endswith('.pdf'):
                    yield os.path.join(d, f)


def check():
    import pymupdf as fitz
    errors = []
    tmp = tempfile.mkdtemp(prefix='expunction-firm-check-')
    try:
        _render_new_clients(tmp)
        # 1. regenerated new client files match the bytes on disk
        compared = 0
        for client in CLIENTS:
            cid = client['id']
            tdir = os.path.join(tmp, client['folder'], cid)
            ddir = os.path.join(ROOT, client['folder'], cid)
            if not os.path.isdir(ddir):
                errors.append('missing folder %s/%s' % (client['folder'], cid))
                continue
            tfiles = sorted(os.listdir(tdir))
            dfiles = sorted(os.listdir(ddir))
            if tfiles != dfiles:
                errors.append('%s: files differ: expected %s, disk %s' % (cid, tfiles, dfiles))
            for f in tfiles:
                if f not in dfiles:
                    continue
                with open(os.path.join(tdir, f), 'rb') as fh:
                    a = fh.read()
                with open(os.path.join(ddir, f), 'rb') as fh:
                    b = fh.read()
                if a != b:
                    errors.append('%s/%s: bytes differ' % (cid, f))
                compared += 1
            # truth key bytes
            tf = os.path.join(tmp, 'truth', cid + '.json')
            df = os.path.join(TRUTH, cid + '.json')
            if not os.path.isfile(df):
                errors.append('missing truth key %s.json' % cid)
            else:
                with open(tf, 'rb') as fh:
                    a = fh.read()
                with open(df, 'rb') as fh:
                    b = fh.read()
                if a != b:
                    errors.append('truth/%s.json: bytes differ' % cid)
                compared += 1

        # 2. every visible text-layer page has the footer
        pages_checked = 0
        for p in _pdf_files():
            doc = fitz.open(p)
            try:
                for i, page in enumerate(doc):
                    if _visible_text_layer(page):
                        pages_checked += 1
                        if FOOTER not in page.get_text():
                            errors.append('%s p%d: text layer lacks the FICTIONAL footer' % (os.path.relpath(p, HERE), i + 1))
            finally:
                doc.close()

        # 3. every client folder has exactly one intake-sheet.pdf
        folders = 0
        for base in ('cases', 'inbox'):
            root = os.path.join(ROOT, base)
            if not os.path.isdir(root):
                continue
            for cid in sorted(os.listdir(root)):
                d = os.path.join(root, cid)
                if not os.path.isdir(d):
                    continue
                folders += 1
                n = sum(1 for f in os.listdir(d) if f == 'intake-sheet.pdf')
                if n != 1:
                    errors.append('%s/%s: %d intake-sheet.pdf files (expected 1)' % (base, cid, n))

        # 4. every SSN in firm_clients.py starts with 000-
        for client in CLIENTS:
            if not client['ssn'].startswith('000-'):
                errors.append('%s: SSN %s does not start with 000-' % (client['id'], client['ssn']))
    finally:
        import shutil
        shutil.rmtree(tmp, ignore_errors=True)

    if errors:
        for e in errors[:40]:
            print('FAIL:', e)
        if len(errors) > 40:
            print('... and %d more' % (len(errors) - 40))
        print('check FAILED: %d error(s)' % len(errors))
        return 1
    print('check OK: %d new clients / %d files match byte-for-byte, %d text-layer pages carry the footer, '
          '%d client folders have one intake sheet, %d SSNs start 000-'
          % (len(CLIENTS), compared, pages_checked, folders, len(CLIENTS)))
    return 0


def main():
    if '--check' in sys.argv[1:]:
        sys.exit(check())
    _render_new_clients(ROOT)
    n = 0
    for root, _, files in os.walk(os.path.join(ROOT, 'cases')):
        n += sum(1 for f in files if f.lower().endswith('.pdf'))
    print('rendered %d firm clients (%d PDFs in fixtures/cases) and %d answer keys' %
          (len(CLIENTS), n, len(CLIENTS)))


if __name__ == '__main__':
    main()
