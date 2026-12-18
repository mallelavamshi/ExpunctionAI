"""Rebuild every sample client's case folder on official blanks and real published layouts, and its answer key.

Arrest and jail papers (DPS CR-43, the jail's screening form, the Art. 15.17 magistrate's warning) are filled
by hand and scanned: image only. Court papers (OCA judgment forms, the county Motion to Dismiss and Order, and
informations, complaints and indictments in their statutory form) are typed and e-filed with a text layer, a
judge's signature and the clerk's filing mark; a few were printed and scanned instead. DA letters, DPS
histories and case summaries follow the real layout of their kind. Every page carries a small FICTIONAL mark;
every person, number and official is invented. Client data: case_data.py (and firm_clients.py).

The blanks are downloaded once into forms/case-blank (git-ignored; forms/case-sources.json lists each URL and
sha256). Word forms are converted to PDF in forms/case-pdf with LibreOffice when missing.

Run:  pnpm fixtures                          (every folder and answer key)
      python fixtures/make_cases.py <id>...  (only those clients)
      python fixtures/make_cases.py --check   (build into a temp folder and compare bytes with what's on disk)
Same bytes on every run.
"""
import hashlib
import json
import os
import subprocess
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))

from case_common import Case  # noqa: E402
from case_court import acquittal, conviction, deferred_order, discharge_order, motion_to_dismiss  # noqa: E402
from case_data import FELONY, all_clients  # noqa: E402
from case_hand import cr43, screening, warning  # noqa: E402
from case_made import case_summary, charging, decline_letter, dps_history  # noqa: E402
from make_firm import intake_facts, intake_sheet_pdf, write_truth  # noqa: E402

HERE = os.path.dirname(os.path.abspath(__file__))
REPO = os.path.dirname(HERE)
FORMS = os.path.join(REPO, 'forms')
SOFFICE = 'C:/Program Files/LibreOffice/program/soffice.exe'

# ---------- which client gets which paper, and the hard cases ----------

PHOTO_WARNING = {'tran-vivian', 'garza-emilio', 'villanueva-carla', 'cole-ethan'}
TURNED = {'brennan-skyler': {'decline': 90}, 'cantu-alexis': {'cr43': 180}, 'doyle-megan': {'screening': 90}}
# One handwritten value nobody can read; a typed paper in the same folder states it too.
ILLEGIBLE = {
    'lowery-jasmine': ('cr43', 'offense_date', 'smudge'),
    'nakamura-ryan': ('cr43', 'statute', 'strike'),
    'whitaker-bianca': ('cr43', 'person_name', 'scrawl'),
    'kaminski-erin': ('cr43', 'offense_date', 'strike'),
    'simmons-isaiah': ('cr43', 'statute', 'smudge'),
    'mendoza-gabriel': ('screening', 'person_name', 'scrawl'),
    'salinas-mateo': ('warning', 'person_name', 'smudge'),
    'bell-marcus': ('cr43', 'offense_date', 'scrawl'),
}
SCANNED = {'nguyen-tasha': {'information': 'fax', 'motion': 'fax'}, 'pryor-jamal': {'acquittal': 'scan'},
           'castillo-rhea': {'discharge': 'scan'}, 'brennan-skyler': {'decline': 'fax'}, 'raman-priya': {'decline': 'scan'},
           'sorensen-blake': {'discharge': 'scan'}, 'holloway-grace': {'conviction': 'scan'}}
FAXED = {'nguyen-tasha': ({'cr43': '2022-03-14', 'information': '2022-03-14', 'motion': '2022-03-14'}, 'HC DIST CLK CRIM REC'),
         'brennan-skyler': ({'cr43': '2025-10-03', 'decline': '2025-10-03'}, 'MONTGOMERY CO DA INTAKE')}
GARBLED_OCR = {'whitfield-dana'}
DPS = {'okafor-malik', 'pryor-jamal', 'holloway-grace', 'ortega-luis', 'hargrove-daniel', 'ashford-simone',
       'tolliver-marcus', 'fletcher-naomi', 'garza-emilio', 'pacheco-veronica', 'stroud-wesley', 'thibodeaux-corey',
       'simmons-isaiah', 'broussard-trevor', 'sorensen-blake'}
SUMMARY = {'castillo-rhea', 'hargrove-daniel', 'lowery-jasmine', 'nakamura-ryan', 'mendoza-gabriel', 'stroud-wesley',
           'simmons-isaiah'}
FORCE_SCREENING = {'doyle-megan', 'mendoza-gabriel'}
FORCE_WARNING = PHOTO_WARNING | {'salinas-mateo'}


def plan_for(c):
    cid = c['id']
    fax, frm = FAXED.get(cid, ({}, ''))
    return {'photo': cid in PHOTO_WARNING, 'rot': TURNED.get(cid, {}), 'illegible': ILLEGIBLE.get(cid),
            'scanned': SCANNED.get(cid, {}), 'fax': fax, 'fax_from': frm, 'ocr': cid in GARBLED_OCR}


def _chance(cid, *key):
    return int(hashlib.sha1(':'.join((cid,) + key).encode()).hexdigest()[:8], 16) / 0xFFFFFFFF


# ---------- the blanks ----------

def blanks():
    """Check every blank is present and unchanged; convert a Word form to PDF if its PDF is missing."""
    src = json.load(open(os.path.join(FORMS, 'case-sources.json'), encoding='utf-8'))
    paths = {}
    for f in src['forms']:
        p = os.path.join(FORMS, 'case-blank', f['file'])
        bad = not os.path.isfile(p) or hashlib.sha256(open(p, 'rb').read()).hexdigest() != f['sha256']
        if bad:
            sys.exit('The blank %s (%s) is missing or changed: download it again from %s into forms/case-blank/%s'
                     % (f['number'], f['title'], f['url'], f['file']))
        if p.endswith(('.docx', '.docm')):
            pdf = os.path.join(FORMS, 'case-pdf', os.path.splitext(os.path.basename(p))[0] + '.pdf')
            if not os.path.isfile(pdf):
                os.makedirs(os.path.dirname(pdf), exist_ok=True)
                subprocess.run([SOFFICE, '--headless', '--convert-to', 'pdf', '--outdir', os.path.dirname(pdf), p], check=True)
            p = pdf
        paths[f['id']] = p
    return paths


# ---------- one client ----------

def build(c, B, root=HERE):
    case = Case(c, root, plan_for(c))
    cid = c['id']
    os.makedirs(case.dir, exist_ok=True)
    for f in os.listdir(case.dir):
        if f.lower().endswith(('.pdf', '.jpg')):
            os.remove(os.path.join(case.dir, f))
    for k, a in enumerate(c['arrests']):
        cr43(case, k, a, B['cr-43'])
        if cid in FORCE_SCREENING or _chance(cid, 'screen', str(k)) < 0.6:
            screening(case, k, a, B['tcjs-screening'])
        if cid in FORCE_WARNING or _chance(cid, 'warn', str(k)) < 0.6:
            warning(case, k, a, B['magistrates-warning'])
    summary_done = False
    for k, a in enumerate(c['arrests']):
        for ch in a['charges']:
            o = ch['outcome']
            if ch['filing_date']:
                if ch['level'] in FELONY:
                    charging(case, k, ch, 'indictment')
                else:
                    if _chance(cid, 'complaint', ch['cause']) < 0.4:
                        charging(case, k, ch, 'complaint')
                    charging(case, k, ch, 'information')
            if o['kind'] == 'acquitted':
                acquittal(case, k, ch, B['judgment-acquittal-jury'])
            elif o['kind'] == 'declined':
                decline_letter(case, k, ch)
            elif o['kind'] == 'dismissed':
                motion_to_dismiss(case, k, ch, B['motion-to-dismiss'])
            elif o['kind'] == 'deferred':
                deferred_order(case, k, ch, B['order-deferred'])
                discharge_order(case, k, ch, B['discharge-order'])
            elif o['kind'] == 'convicted':
                conviction(case, k, ch, B['judgment-conviction-court'])
            if cid in SUMMARY and not summary_done and ch['cause'] and o['kind'] != 'pending':
                case_summary(case, k, ch)
                summary_done = True
    if cid in DPS:
        dps_history(case, break_before_court=(cid == 'pryor-jamal'))
    intake_sheet_pdf(case.path('intake-sheet.pdf'), c['name'], c['dob'], c['sex'], c['race'], c['dl'], c['ssn'], c['address'])
    case.add('intake-sheet.pdf', 1, 'intake_sheet', 'Client Intake',
             [{'field': f['field'], 'value': f['value']} for f in intake_facts('intake-sheet.pdf', c)])
    check_illegible(case)
    write_key(case, root)
    return case


def check_illegible(case):
    ill = case.plan['illegible']
    if not ill:
        return
    hits = [(p, f) for p in case.papers for f in p['facts'] if f.get('illegible')]
    assert len(hits) == 1, '%s: expected one unreadable value, found %d' % (case.id, len(hits))
    field = hits[0][1]['field']
    want = {'person_name': case.c['name'],
            'offense_date': case.c['arrests'][0]['charges'][0]['offense_date'],
            'statute': case.c['arrests'][0]['charges'][0]['statute']}[field]
    typed = [p for p in case.papers if p['docType'] not in ('booking_sheet', 'intake_sheet')
             and any(f['field'] == field and f['value'] == want for f in p['facts'])]
    assert typed, '%s: no typed paper also states the unreadable %s' % (case.id, field)


def write_key(case, root):
    c = case.c
    docs, facts = [], []
    for p in case.papers:
        docs.append({'file': p['file'], 'pages': p['pages'], 'docType': p['docType'], 'title': p['title']})
        for f in p['facts']:
            row = {'file': p['file'], 'docType': p['docType'], 'field': f['field'], 'value': f['value']}
            if 'group' in f:
                row['group'] = f['group']
            if f.get('illegible'):
                row['illegible'] = True
            facts.append(row)
    write_truth(os.path.join(root, 'truth', c['id'] + '.json'), {
        'caseId': c['id'],
        'note': note(case),
        'expected': c['expected'],
        'documents': docs,
        'facts': facts,
        'expectedResult': c['result'],
    })


def note(case):
    bits = ['Papers: ' + ', '.join(p['file'] for p in case.papers) + '.']
    pl = case.plan
    if pl['illegible']:
        bits.append('Unreadable by hand: %s on the %s.' % (pl['illegible'][1].replace('_', ' '), pl['illegible'][0]))
    for kind, deg in pl['rot'].items():
        bits.append('The %s page is turned %d degrees.' % (kind, deg))
    if pl['photo']:
        bits.append("The magistrate's warning is a phone photo.")
    for kind, style in pl['scanned'].items():
        bits.append('The %s was printed and %s.' % (kind, 'faxed' if style == 'fax' else 'scanned'))
    if pl['ocr']:
        bits.append('The CR-43 scan carries a garbled OCR text layer.')
    return ' '.join(bits)


def check(clients, B):
    """Build into a temporary folder and compare byte for byte with what is on disk."""
    import shutil
    import tempfile
    tmp = tempfile.mkdtemp(prefix='expunction-cases-')
    bad = []
    try:
        os.makedirs(os.path.join(tmp, 'truth'))
        for c in clients:
            build(c, B, tmp)
            mine = os.path.join(tmp, c['folder'], c['id'])
            disk = os.path.join(HERE, c['folder'], c['id'])
            pairs = [(os.path.join(mine, f), os.path.join(disk, f)) for f in sorted(os.listdir(mine))]
            pairs.append((os.path.join(tmp, 'truth', c['id'] + '.json'), os.path.join(HERE, 'truth', c['id'] + '.json')))
            for a, b in pairs:
                if not os.path.isfile(b) or open(a, 'rb').read() != open(b, 'rb').read():
                    bad.append(os.path.relpath(b, HERE))
    finally:
        shutil.rmtree(tmp, ignore_errors=True)
    for b in bad:
        print('DIFFERS:', b)
    print('check %s: %d clients' % ('FAILED' if bad else 'OK, same bytes', len(clients)))
    return 1 if bad else 0


def main(argv):
    B = blanks()
    clients = all_clients()
    only = [a for a in argv if not a.startswith('--')]
    if only:
        clients = [c for c in clients if c['id'] in only]
    if '--check' in argv:
        sys.exit(check(clients, B))
    for c in clients:
        case = build(c, B)
        print('%-8s %-20s %s' % (c['folder'], c['id'], ', '.join(p['file'] for p in case.papers)))
    print('rebuilt %d client folders and answer keys' % len(clients))


if __name__ == '__main__':
    main(sys.argv[1:])
