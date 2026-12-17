"""Make fictional sample case folders for the case-document reader.

Every person, cause number and event here is made up. Each page carries a
"FICTIONAL TEST DOCUMENT" footer so nothing can pass for a real record.

Typed court documents get a text layer (like PDFs exported from a court
system). Booking sheets and DPS histories are image-only, like scans.

Run: python fixtures/make_fixtures.py
"""
import io
import os
import random
import sys

import pymupdf as fitz
from PIL import Image, ImageDraw, ImageFilter, ImageFont
from reportlab.lib.pagesizes import letter
from reportlab.pdfgen import canvas

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from make_firm import intake_sheet_pdf, intake_facts, write_truth  # noqa: E402

ROOT = os.path.join(os.path.dirname(os.path.abspath(__file__)), 'cases')
TRUTH = os.path.join(os.path.dirname(os.path.abspath(__file__)), 'truth')


def _doc_facts(file, doc_type, rows):
    return [{'file': file, 'docType': doc_type, 'field': k, 'value': v} for k, v in rows]
FOOTER = 'FICTIONAL TEST DOCUMENT - Expunction AI sample data - not a real record'
W, H = letter


# ---------- typed documents (text layer) ----------

def typed_pdf(path, pages):
    """pages: list of lists of (kind, text). kind: center|centerb|para|line|sign|gap"""
    c = canvas.Canvas(path, pagesize=letter, invariant=1)  # no timestamps: same bytes every run
    c.setTitle(os.path.basename(path))
    for blocks in pages:
        y = H - 72
        for kind, text in blocks:
            if kind == 'gap':
                y -= 14
                continue
            if kind in ('center', 'centerb'):
                c.setFont('Times-Bold' if kind == 'centerb' else 'Times-Roman', 12)
                c.drawCentredString(W / 2, y, text)
                y -= 16
            elif kind == 'line':
                c.setFont('Times-Roman', 12)
                c.drawString(72, y, text)
                y -= 16
            elif kind == 'cap':  # caption row: (left, right) with the section mark between
                left, right = text
                c.setFont('Times-Roman', 12)
                c.drawString(72, y, left)
                c.drawString(300, y, '§')
                c.drawString(324, y, right)
                y -= 16
            elif kind == 'sign':
                y -= 18
                c.line(330, y, 540, y)
                c.setFont('Times-Roman', 11)
                c.drawString(330, y - 14, text)
                y -= 30
            elif kind == 'para':
                c.setFont('Times-Roman', 12)
                for ln in wrap(text, 84):
                    c.drawString(72, y, ln)
                    y -= 16
                y -= 6
        c.setFont('Helvetica', 7.5)
        c.drawCentredString(W / 2, 36, FOOTER)
        c.showPage()
    c.save()


def wrap(text, n):
    out, cur = [], ''
    for w in text.split():
        if len(cur) + len(w) + 1 > n:
            out.append(cur)
            cur = w
        else:
            cur = (cur + ' ' + w).strip()
    if cur:
        out.append(cur)
    return out


def caption(cause, court, county, defendant):
    return [
        ('centerb', 'CAUSE NO. %s' % cause),
        ('gap', ''),
        ('cap', ('THE STATE OF TEXAS', 'IN THE %s' % court.upper())),
        ('cap', ('', '')),
        ('cap', ('V.', 'OF')),
        ('cap', ('', '')),
        ('cap', (defendant.upper(), '%s COUNTY, TEXAS' % county.upper())),
        ('gap', ''),
    ]


# ---------- scanned documents (image only) ----------

def font(size, bold=False):
    return ImageFont.truetype('C:/Windows/Fonts/%s' % ('courbd.ttf' if bold else 'cour.ttf'), size)


def scan_image(title, rows, seed, extra=None):
    rnd = random.Random(seed)
    im = Image.new('L', (1700, 2200), 245)
    d = ImageDraw.Draw(im)
    d.text((120, 120), title, font=font(40, True), fill=25)
    d.line((120, 185, 1580, 185), fill=60, width=3)
    y = 240
    for label, value in rows:
        if label is None:
            d.text((120, y), value, font=font(30, True), fill=30)
            y += 70
            continue
        d.text((140, y), label, font=font(30, True), fill=35)
        d.text((720, y), value, font=font(30), fill=35)
        d.line((140, y + 52, 1560, y + 52), fill=185, width=1)
        y += 78
    if extra:
        extra(d, y)
    d.text((300, 2110), FOOTER, font=font(22), fill=90)
    for _ in range(2600):  # speckle
        x, yy = rnd.randrange(1700), rnd.randrange(2200)
        d.point((x, yy), fill=rnd.randrange(120, 200))
    im = im.rotate(rnd.uniform(-0.9, 0.9), resample=Image.BICUBIC, fillcolor=245)
    im = im.filter(ImageFilter.GaussianBlur(0.6))
    buf = io.BytesIO()
    im.save(buf, 'PNG', optimize=True)
    return buf.getvalue()


def scanned_pdf(path, pngs):
    doc = fitz.open()
    for png in pngs:
        page = doc.new_page(width=W, height=H)
        page.insert_image(page.rect, stream=png)
    doc.set_metadata({'title': os.path.basename(path), 'producer': 'Scanner (fictional)'})
    doc.save(path, deflate=True, no_new_id=True)
    doc.close()


# ---------- the cases ----------

def case_okafor():
    d = os.path.join(ROOT, 'okafor-malik')
    os.makedirs(d, exist_ok=True)
    court, county, cause = 'County Criminal Court at Law No. 9', 'Harris', '2389117'
    NAME = 'Malik Okafor'
    typed_pdf(os.path.join(d, 'information.pdf'), [caption(cause, court, county, NAME) + [
        ('centerb', 'INFORMATION'),
        ('gap', ''),
        ('para', 'In the name and by the authority of the State of Texas: The undersigned Assistant District Attorney '
                 'of Harris County, Texas, presents in the County Criminal Court at Law No. 9 of Harris County, Texas, '
                 'that in Harris County, Texas, MALIK OKAFOR, hereafter styled the Defendant, heretofore on or about '
                 'March 4, 2021, did then and there unlawfully appropriate, by acquiring and otherwise exercising control '
                 'over, property, namely, merchandise, owned by the complainant, of the value of at least $100 and less '
                 'than $750, with the intent to deprive the complainant of the property.'),
        ('para', 'Offense: Theft of Property >= $100 < $750. Texas Penal Code Section 31.03(e)(2)(A). '
                 'Class B Misdemeanor.'),
        ('para', 'Against the peace and dignity of the State.'),
        ('line', 'Filed: March 5, 2021'),
        ('sign', 'Assistant District Attorney (fictional)'),
    ]])
    typed_pdf(os.path.join(d, 'order-of-dismissal.pdf'), [caption(cause, court, county, NAME) + [
        ('centerb', "STATE'S MOTION TO DISMISS AND ORDER OF DISMISSAL"),
        ('gap', ''),
        ('para', 'Now comes the State of Texas, by her Assistant District Attorney, and respectfully moves the Court to '
                 'dismiss the above entitled and numbered criminal action against MALIK OKAFOR, charged with Theft of '
                 'Property >= $100 < $750, for the following reason: The evidence is insufficient to prove the case '
                 'beyond a reasonable doubt.'),
        ('sign', 'Assistant District Attorney (fictional)'),
        ('gap', ''),
        ('centerb', 'ORDER'),
        ('para', "On this the 12th day of August, 2021, the State's motion to dismiss is GRANTED, and the above entitled "
                 'and numbered cause is hereby DISMISSED.'),
        ('sign', 'Judge Presiding (fictional)'),
    ]])
    booking = scan_image('SHERIFF - BOOKING SHEET (FICTIONAL)', [
        ('BOOKING NO', 'TEST-21-0304-118'),
        ('NAME', 'OKAFOR, MALIK'),
        ('DOB', '06/09/1994'),
        ('SEX / RACE', 'M / B'),
        ('ARREST DATE', '03/04/2021'),
        ('ARREST TIME', '18:42'),
        ('ARRESTING AGENCY', 'HOUSTON POLICE DEPT'),
        ('CHARGE', 'THEFT PROP >=$100<$750'),
        ('LEVEL', 'CLASS B MISDEMEANOR'),
        ('BOND', '$500 PERSONAL RECOGNIZANCE'),
    ], seed=11)
    scanned_pdf(os.path.join(d, 'booking-sheet.pdf'), [booking])
    dps = scan_image('DPS COMPUTERIZED CRIMINAL HISTORY (FICTIONAL)', [
        ('NAME', 'OKAFOR, MALIK'),
        ('DOB', '06/09/1994'),
        ('SID', 'TX-TEST-0458821'),
        (None, 'ARREST CYCLE 1'),
        ('ARREST DATE', '03/04/2021'),
        ('AGENCY', 'HOUSTON POLICE DEPT'),
        ('OFFENSE', 'THEFT PROP >=$100<$750'),
        ('LEVEL', 'MB'),
        ('DISPOSITION', 'DISMISSED'),
        ('DISPOSITION DATE', '08/12/2021'),
        (None, 'END OF RECORD'),
    ], seed=12)
    scanned_pdf(os.path.join(d, 'dps-history.pdf'), [dps])
    intake_sheet_pdf(os.path.join(d, 'intake-sheet.pdf'), NAME, '1994-06-09', 'male', 'Black',
                     '99031247', '000-31-7742', '5214 Windmill Run, Houston, TX 77040')
    c = {'id': 'okafor-malik', 'name': NAME, 'dob': '1994-06-09', 'sex': 'male', 'race': 'Black',
         'dl': '99031247', 'ssn': '000-31-7742', 'address': '5214 Windmill Run, Houston, TX 77040'}
    write_truth(os.path.join(TRUTH, 'okafor-malik.json'), {
        'caseId': 'okafor-malik',
        'note': 'Theft of property arrest with a typed information and dismissal order, a scanned booking sheet and a scanned DPS history.',
        'expected': 'Expunction eligible since 2023-08-12: dismissed for insufficient evidence (not a 55A.053 reason), so misdemeanor limitations ran from the offense date, with the pending time left out (art. 55A.054).',
        'documents': [
            {'file': 'booking-sheet.pdf', 'pages': [1], 'docType': 'booking_sheet'},
            {'file': 'information.pdf', 'pages': [1], 'docType': 'charging_instrument'},
            {'file': 'order-of-dismissal.pdf', 'pages': [1], 'docType': 'dismissal_order'},
            {'file': 'dps-history.pdf', 'pages': [1], 'docType': 'dps_criminal_history'},
            {'file': 'intake-sheet.pdf', 'pages': [1], 'docType': 'intake_sheet'},
        ],
        'facts': _doc_facts('booking-sheet.pdf', 'booking_sheet', [
            ('person_name', NAME), ('date_of_birth', '1994-06-09'), ('arrest_date', '2021-03-04'),
            ('arresting_agency', 'Houston Police Dept'), ('booking_number', 'TEST-21-0304-118'),
            ('offense', 'Theft Prop >=$100<$750'), ('offense_level', 'class_b')])
        + _doc_facts('information.pdf', 'charging_instrument', [
            ('person_name', NAME), ('cause_number', cause), ('court', court), ('county', county),
            ('offense', 'Theft of Property >=$100 < $750'), ('statute', 'Texas Penal Code Section 31.03(e)(2)(A)'),
            ('offense_level', 'class_b'), ('offense_date', '2021-03-04'), ('filing_date', '2021-03-05')])
        + _doc_facts('order-of-dismissal.pdf', 'dismissal_order', [
            ('person_name', NAME), ('cause_number', cause), ('court', court), ('county', county),
            ('offense', 'Theft of Property >=$100 < $750'), ('disposition', 'dismissed'),
            ('disposition_date', '2021-08-12'),
            ('dismissal_reason', 'The evidence is insufficient to prove the case beyond a reasonable doubt')])
        + _doc_facts('dps-history.pdf', 'dps_criminal_history', [
            ('person_name', NAME), ('date_of_birth', '1994-06-09'), ('arrest_date', '2021-03-04'),
            ('arresting_agency', 'Houston Police Dept'), ('offense', 'Theft Prop >=$100<$750'),
            ('offense_level', 'class_b'), ('disposition', 'dismissed'), ('disposition_date', '2021-08-12')])
        + intake_facts('intake-sheet.pdf', c),
        'expectedResult': {'status': 'eligible', 'remedy': 'expunction', 'eligibleOn': '2023-08-12', 'rule': '55A.054'},
    })


def case_ferreira():
    d = os.path.join(ROOT, 'ferreira-sam')
    os.makedirs(d, exist_ok=True)
    court, county, cause = 'County Court at Law No. 4', 'Montgomery', '18-331206'
    NAME = 'Sam Ferreira'
    typed_pdf(os.path.join(d, 'order-of-deferred-adjudication.pdf'), [
        caption(cause, court, county, NAME) + [
            ('centerb', 'ORDER OF DEFERRED ADJUDICATION'),
            ('gap', ''),
            ('line', 'Defendant: SAM FERREIRA'),
            ('line', 'Offense: Possession of Marijuana < 2 oz'),
            ('line', 'Statute: Health and Safety Code 481.121(b)(1)'),
            ('line', 'Degree of Offense: Class B Misdemeanor'),
            ('line', 'Date of Offense: August 20, 2018'),
            ('line', 'Plea to Offense: Guilty'),
            ('line', 'Date Order Entered: November 2, 2018'),
            ('line', 'Period of Community Supervision: 12 months'),
            ('gap', ''),
            ('para', 'The Court finds that the evidence substantiates the Defendant\'s guilt, but that it is in the best '
                     'interest of society and the Defendant to defer further proceedings without entering an adjudication '
                     'of guilt, and to place the Defendant on community supervision.'),
        ],
        [
            ('centerb', 'CONDITIONS OF COMMUNITY SUPERVISION (CONTINUED)'),
            ('gap', ''),
            ('para', 'The Defendant shall commit no offense against the laws of this State, report as directed, pay all '
                     'fines and costs, and complete 24 hours of community service.'),
            ('para', 'Signed and entered on November 2, 2018.'),
            ('sign', 'Judge Presiding (fictional)'),
        ],
    ])
    typed_pdf(os.path.join(d, 'order-of-discharge.pdf'), [caption(cause, court, county, NAME) + [
        ('centerb', 'ORDER OF DISCHARGE AND DISMISSAL'),
        ('gap', ''),
        ('para', 'On November 4, 2019, the Court finds that the Defendant, SAM FERREIRA, has satisfactorily fulfilled the '
                 'conditions of community supervision for the offense of Possession of Marijuana < 2 oz, and the period '
                 'of community supervision has expired.'),
        ('para', 'It is therefore ORDERED that the proceedings against the Defendant are DISMISSED and the Defendant is '
                 'DISCHARGED.'),
        ('sign', 'Judge Presiding (fictional)'),
    ]])
    typed_pdf(os.path.join(d, 'booking-record.pdf'), [[
        ('centerb', 'MONTGOMERY COUNTY JAIL - BOOKING RECORD (FICTIONAL)'),
        ('gap', ''),
        ('line', 'Booking Number: TEST-18-0820-044'),
        ('line', 'Name: FERREIRA, SAM'),
        ('line', 'Date of Birth: 01/27/1990'),
        ('line', 'Arrest Date: 08/20/2018'),
        ('line', 'Arresting Agency: Conroe Police Department'),
        ('line', 'Charge: POSS MARIJ <2OZ'),
        ('line', 'Level: Class B Misdemeanor'),
        ('line', 'Release: 08/21/2018, cash bond'),
    ]])
    intake_sheet_pdf(os.path.join(d, 'intake-sheet.pdf'), NAME, '1990-01-27', 'male', 'White',
                     '99186402', '000-58-3107', '1408 Magnolia Bend, Conroe, TX 77301')
    c = {'id': 'ferreira-sam', 'name': NAME, 'dob': '1990-01-27', 'sex': 'male', 'race': 'White',
         'dl': '99186402', 'ssn': '000-58-3107', 'address': '1408 Magnolia Bend, Conroe, TX 77301'}
    write_truth(os.path.join(TRUTH, 'ferreira-sam.json'), {
        'caseId': 'ferreira-sam',
        'note': 'Marijuana possession on deferred adjudication, discharged: a typed deferred order, a typed discharge order and a typed booking record.',
        'expected': 'Nondisclosure eligible since 2019-11-04: nonviolent misdemeanor on deferred adjudication, discharged after more than 180 days (Gov\'t Code § 411.072). Expunction not eligible.',
        'documents': [
            {'file': 'order-of-deferred-adjudication.pdf', 'pages': [1, 2], 'docType': 'deferred_adjudication_order'},
            {'file': 'order-of-discharge.pdf', 'pages': [1], 'docType': 'discharge_order'},
            {'file': 'booking-record.pdf', 'pages': [1], 'docType': 'booking_sheet'},
            {'file': 'intake-sheet.pdf', 'pages': [1], 'docType': 'intake_sheet'},
        ],
        'facts': _doc_facts('order-of-deferred-adjudication.pdf', 'deferred_adjudication_order', [
            ('person_name', NAME), ('cause_number', cause), ('court', court), ('county', county),
            ('offense', 'Possession of Marijuana < 2 oz'), ('statute', 'Health and Safety Code 481.121(b)(1)'),
            ('offense_level', 'class_b'), ('offense_date', '2018-08-20'), ('plea', 'Guilty'),
            ('plea_date', '2018-11-02'), ('supervision_period', '12 months'),
            ('disposition', 'deferred_adjudication'), ('disposition_date', '2018-11-02')])
        + _doc_facts('order-of-discharge.pdf', 'discharge_order', [
            ('person_name', NAME), ('cause_number', cause), ('court', court), ('county', county),
            ('offense', 'Possession of Marijuana < 2 oz'), ('disposition', 'discharged'),
            ('disposition_date', '2019-11-04')])
        + _doc_facts('booking-record.pdf', 'booking_sheet', [
            ('person_name', NAME), ('date_of_birth', '1990-01-27'), ('arrest_date', '2018-08-20'),
            ('arresting_agency', 'Conroe Police Department'), ('booking_number', 'TEST-18-0820-044'),
            ('offense', 'Poss Marij <2oz'), ('offense_level', 'class_b')])
        + intake_facts('intake-sheet.pdf', c),
        'expectedResult': {'status': 'eligible', 'remedy': 'nondisclosure', 'eligibleOn': '2019-11-04', 'rule': '411.072'},
    })


def case_sato():
    d = os.path.join(ROOT, 'sato-hana')
    os.makedirs(d, exist_ok=True)
    court, county = 'County Court at Law No. 2', 'Galveston'
    NAME = 'Hana Sato'
    typed_pdf(os.path.join(d, 'judgment-dwi.pdf'), [caption('MD-0412-2019', court, county, NAME) + [
        ('centerb', 'JUDGMENT OF CONVICTION BY COURT - WAIVER OF JURY TRIAL'),
        ('gap', ''),
        ('line', 'Defendant: HANA SATO'),
        ('line', 'Offense: Driving While Intoxicated'),
        ('line', 'Statute: Penal Code 49.04'),
        ('line', 'Degree: Class B Misdemeanor'),
        ('line', 'Date of Offense: October 6, 2019'),
        ('line', 'Plea: Guilty'),
        ('line', 'Date Judgment Entered: February 10, 2020'),
        ('line', 'Punishment: 3 days county jail, $750 fine'),
        ('gap', ''),
        ('para', 'The Court finds the Defendant GUILTY of the offense indicated above and assesses punishment as indicated.'),
        ('sign', 'Judge Presiding (fictional)'),
    ]])
    typed_pdf(os.path.join(d, 'dismissal-evading.pdf'), [caption('MD-0413-2019', court, county, NAME) + [
        ('centerb', 'MOTION TO DISMISS AND ORDER'),
        ('gap', ''),
        ('para', 'The State moves to dismiss the charge of Evading Arrest or Detention against HANA SATO because the '
                 'Defendant was convicted in another case, Cause No. MD-0412-2019, arising from the same arrest.'),
        ('para', 'The motion is GRANTED and this cause is DISMISSED on February 10, 2020.'),
        ('sign', 'Judge Presiding (fictional)'),
    ]])
    booking = scan_image('SHERIFF - BOOKING SHEET (FICTIONAL)', [
        ('BOOKING NO', 'TEST-19-1006-207'),
        ('NAME', 'SATO, HANA'),
        ('DOB', '11/30/1988'),
        ('ARREST DATE', '10/06/2019'),
        ('ARRESTING AGENCY', 'GALVESTON POLICE DEPT'),
        (None, 'CHARGES'),
        ('CHARGE 1', 'DRIVING WHILE INTOXICATED'),
        ('LEVEL 1', 'CLASS B MISDEMEANOR'),
        ('CHARGE 2', 'EVADING ARREST/DETENTION'),
        ('LEVEL 2', 'CLASS A MISDEMEANOR'),
    ], seed=31)
    scanned_pdf(os.path.join(d, 'booking-sheet.pdf'), [booking])
    intake_sheet_pdf(os.path.join(d, 'intake-sheet.pdf'), NAME, '1988-11-30', 'female', 'Asian',
                     '99374126', '000-66-4821', '2814 Harbor Light Lane, Galveston, TX 77550')
    c = {'id': 'sato-hana', 'name': NAME, 'dob': '1988-11-30', 'sex': 'female', 'race': 'Asian',
         'dl': '99374126', 'ssn': '000-66-4821', 'address': '2814 Harbor Light Lane, Galveston, TX 77550'}
    write_truth(os.path.join(TRUTH, 'sato-hana.json'), {
        'caseId': 'sato-hana',
        'note': 'DWI conviction with a companion evading charge dismissed after the conviction; a scanned booking sheet with two charges.',
        'expected': 'Nondisclosure eligible since 2025-02-10: Class B DWI conviction without community supervision, five years after the judgment (Gov\'t Code § 411.0736). Expunction not eligible.',
        'documents': [
            {'file': 'judgment-dwi.pdf', 'pages': [1], 'docType': 'judgment_of_conviction'},
            {'file': 'dismissal-evading.pdf', 'pages': [1], 'docType': 'dismissal_order'},
            {'file': 'booking-sheet.pdf', 'pages': [1], 'docType': 'booking_sheet'},
            {'file': 'intake-sheet.pdf', 'pages': [1], 'docType': 'intake_sheet'},
        ],
        'facts': _doc_facts('judgment-dwi.pdf', 'judgment_of_conviction', [
            ('person_name', NAME), ('cause_number', 'MD-0412-2019'), ('court', court), ('county', county),
            ('offense', 'Driving While Intoxicated'), ('statute', 'Penal Code 49.04'), ('offense_level', 'class_b'),
            ('offense_date', '2019-10-06'), ('plea', 'Guilty'), ('disposition', 'convicted'),
            ('disposition_date', '2020-02-10'), ('sentence', '3 days county jail, $750 fine')])
        + _doc_facts('dismissal-evading.pdf', 'dismissal_order', [
            ('person_name', NAME), ('cause_number', 'MD-0413-2019'), ('court', court), ('county', county),
            ('offense', 'Evading Arrest or Detention'), ('disposition', 'dismissed'),
            ('disposition_date', '2020-02-10'),
            ('dismissal_reason', 'the Defendant was convicted in another case, Cause No. MD-0412-2019, arising from the same arrest')])
        + _doc_facts('booking-sheet.pdf', 'booking_sheet', [
            ('person_name', NAME), ('date_of_birth', '1988-11-30'), ('arrest_date', '2019-10-06'),
            ('arresting_agency', 'Galveston Police Dept'), ('booking_number', 'TEST-19-1006-207'),
            ('offense', 'Driving While Intoxicated'), ('offense_level', 'class_b')])
        + [{'file': 'booking-sheet.pdf', 'docType': 'booking_sheet', 'field': 'offense',
            'value': 'Evading Arrest/Detention', 'group': 2},
           {'file': 'booking-sheet.pdf', 'docType': 'booking_sheet', 'field': 'offense_level',
            'value': 'class_a', 'group': 2}]
        + intake_facts('intake-sheet.pdf', c),
        'expectedResult': {'status': 'eligible', 'remedy': 'nondisclosure', 'eligibleOn': '2025-02-10', 'rule': '411.0736'},
    })


def case_raman():
    """Arrested, but the DA declined to file: eligible one year after the arrest."""
    d = os.path.join(ROOT, 'raman-priya')
    os.makedirs(d, exist_ok=True)
    booking = scan_image('POLICE DEPT - ARREST / BOOKING RECORD (FICTIONAL)', [
        ('BOOKING NO', 'TEST-25-1218-061'),
        ('NAME', 'RAMAN, PRIYA'),
        ('DOB', '04/22/1997'),
        ('ARREST DATE', '12/18/2025'),
        ('ARRESTING AGENCY', 'SUGAR LAND POLICE DEPT'),
        ('CHARGE', 'CRIMINAL TRESPASS'),
        ('LEVEL', 'CLASS B MISDEMEANOR'),
        ('RELEASE', '12/18/2025 - PERSONAL BOND'),
    ], seed=41)
    scanned_pdf(os.path.join(d, 'booking-record.pdf'), [booking])
    typed_pdf(os.path.join(d, 'da-decline-letter.pdf'), [[
        ('centerb', 'OFFICE OF THE DISTRICT ATTORNEY (FICTIONAL)'),
        ('center', 'Fort Bend County, Texas - Intake Division'),
        ('gap', ''),
        ('line', 'January 9, 2026'),
        ('gap', ''),
        ('line', 'Re: Priya Raman'),
        ('line', 'Arrest date: December 18, 2025'),
        ('line', 'Arresting agency: Sugar Land Police Department'),
        ('line', 'Offense referred: Criminal Trespass (Class B Misdemeanor)'),
        ('gap', ''),
        ('centerb', 'NOTICE OF CHARGE REFUSAL'),
        ('gap', ''),
        ('para', 'After review of the offense report submitted by the Sugar Land Police Department, this office has '
                 'declined to file charges against Priya Raman for the offense referred above. No information will be '
                 'filed based on this arrest.'),
        ('sign', 'Assistant District Attorney (fictional)'),
    ]])
    intake_sheet_pdf(os.path.join(d, 'intake-sheet.pdf'), 'Priya Raman', '1997-04-22', 'female', 'Asian',
                     '99263054', '000-72-5968', '3407 Riverstone Loop, Sugar Land, TX 77479')
    c = {'id': 'raman-priya', 'name': 'Priya Raman', 'dob': '1997-04-22', 'sex': 'female', 'race': 'Asian',
         'dl': '99263054', 'ssn': '000-72-5968', 'address': '3407 Riverstone Loop, Sugar Land, TX 77479'}
    write_truth(os.path.join(TRUTH, 'raman-priya.json'), {
        'caseId': 'raman-priya',
        'note': 'Arrested for Class B criminal trespass; the DA declined to file. A scanned booking record and a typed declination letter.',
        'expected': 'Expunction waiting until 2026-12-18: no charge filed for a Class B misdemeanor, one year after the arrest on 2025-12-18 (art. 55A.052(a)(2)).',
        'documents': [
            {'file': 'booking-record.pdf', 'pages': [1], 'docType': 'booking_sheet'},
            {'file': 'da-decline-letter.pdf', 'pages': [1], 'docType': 'charge_declined'},
            {'file': 'intake-sheet.pdf', 'pages': [1], 'docType': 'intake_sheet'},
        ],
        'facts': _doc_facts('booking-record.pdf', 'booking_sheet', [
            ('person_name', 'Priya Raman'), ('date_of_birth', '1997-04-22'), ('arrest_date', '2025-12-18'),
            ('arresting_agency', 'Sugar Land Police Dept'), ('booking_number', 'TEST-25-1218-061'),
            ('offense', 'Criminal Trespass'), ('offense_level', 'class_b')])
        + _doc_facts('da-decline-letter.pdf', 'charge_declined', [
            ('person_name', 'Priya Raman'), ('arrest_date', '2025-12-18'),
            ('arresting_agency', 'Sugar Land Police Department'), ('county', 'Fort Bend'),
            ('offense', 'Criminal Trespass'), ('offense_level', 'class_b'),
            ('disposition', 'not_filed'), ('disposition_date', '2026-01-09')])
        + intake_facts('intake-sheet.pdf', c),
        'expectedResult': {'status': 'waiting', 'remedy': 'expunction', 'eligibleOn': '2026-12-18', 'rule': '55A.052'},
    })


if __name__ == '__main__':
    case_okafor()
    case_ferreira()
    case_sato()
    case_raman()
    for root, _, files in os.walk(ROOT):
        for f in sorted(files):
            p = os.path.join(root, f)
            print('%-58s %6.0f KB' % (os.path.relpath(p, ROOT), os.path.getsize(p) / 1024))
