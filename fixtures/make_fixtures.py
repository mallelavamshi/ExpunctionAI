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

import pymupdf as fitz
from PIL import Image, ImageDraw, ImageFilter, ImageFont
from reportlab.lib.pagesizes import letter
from reportlab.pdfgen import canvas

ROOT = os.path.join(os.path.dirname(os.path.abspath(__file__)), 'cases')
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


if __name__ == '__main__':
    case_okafor()
    case_ferreira()
    case_sato()
    case_raman()
    for root, _, files in os.walk(ROOT):
        for f in sorted(files):
            p = os.path.join(root, f)
            print('%-58s %6.0f KB' % (os.path.relpath(p, ROOT), os.path.getsize(p) / 1024))
