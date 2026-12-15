"""Make fictional inbox case folders of PDFs for the case-document reader.

Every person, cause number and event here is made up. Each page carries a
"FICTIONAL TEST DOCUMENT" footer so nothing can pass for a real record.

Run: python fixtures/make_inbox.py
"""
import os
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from make_fixtures import typed_pdf, caption, scan_image, scanned_pdf

ROOT = os.path.join(os.path.dirname(os.path.abspath(__file__)), 'inbox')


def case_bell():
    """Acquitted at trial: eligible for expunction."""
    d = os.path.join(ROOT, 'bell-marcus')
    os.makedirs(d, exist_ok=True)
    booking = scan_image('COUNTY SHERIFF - BOOKING SHEET (FICTIONAL)', [
        ('BOOKING NO', 'TEST-15-1103-114'),
        ('NAME', 'BELL, MARCUS'),
        ('DOB', '09/14/1990'),
        ('ARREST DATE', '11/03/2015'),
        ('ARRESTING AGENCY', 'CONROE POLICE DEPT'),
        ('CHARGE', 'ASSAULT CAUSES BODILY INJURY'),
        ('LEVEL', 'CLASS A MISDEMEANOR'),
        ('RELEASE', '11/04/2015 - SURETY BOND'),
    ], seed=51)
    scanned_pdf(os.path.join(d, 'booking-sheet.pdf'), [booking])
    typed_pdf(os.path.join(d, 'judgment-of-acquittal.pdf'), [
        caption('15-08841', 'County Court at Law No. 3', 'Montgomery', 'Marcus Bell') + [
            ('centerb', 'JUDGMENT OF ACQUITTAL'),
            ('gap', ''),
            ('para', 'On May 10, 2016, this cause was called for trial. The State appeared by her Assistant District '
                     'Attorney and the Defendant, Marcus Bell, appeared in person with counsel. The Defendant was '
                     'charged by information filed November 20, 2015 with the offense of Assault Causes Bodily Injury, '
                     'a Class A misdemeanor, alleged to have been committed on or about November 3, 2015. A jury was '
                     'selected, heard the evidence and returned a verdict of NOT GUILTY.'),
            ('para', 'IT IS THEREFORE ORDERED, ADJUDGED AND DECREED that the Defendant is ACQUITTED of the offense '
                     'charged and is discharged.'),
            ('line', 'SIGNED on May 10, 2016.'),
            ('sign', 'Judge Presiding (fictional)'),
        ],
    ])


def case_mensah():
    """Deferred adjudication, discharged: eligible."""
    d = os.path.join(ROOT, 'mensah-kofi')
    os.makedirs(d, exist_ok=True)
    court, county, cause = 'County Criminal Court at Law No. 11', 'Harris', '2412207'
    NAME = 'Kofi Mensah'
    booking = scan_image('POLICE DEPT - ARREST / BOOKING RECORD (FICTIONAL)', [
        ('BOOKING NO', 'TEST-23-0402-207'),
        ('NAME', 'MENSAH, KOFI'),
        ('DOB', '02/27/1994'),
        ('ARREST DATE', '04/02/2023'),
        ('ARRESTING AGENCY', 'HOUSTON POLICE DEPT'),
        ('CHARGE', 'ASSAULT - BODILY INJURY'),
        ('LEVEL', 'CLASS A MISDEMEANOR'),
        ('RELEASE', '04/03/2023 - PERSONAL BOND'),
    ], seed=52)
    scanned_pdf(os.path.join(d, 'booking-sheet.pdf'), [booking])
    typed_pdf(os.path.join(d, 'order-of-deferred-adjudication.pdf'), [
        caption(cause, court, county, NAME) + [
            ('centerb', 'ORDER OF DEFERRED ADJUDICATION'),
            ('gap', ''),
            ('line', 'Offense: Assault - Bodily Injury'),
            ('line', 'Statute: Penal Code § 22.01(a)(1)'),
            ('line', 'Degree: Class A Misdemeanor'),
            ('line', 'Date of Offense: April 2, 2023'),
            ('line', 'Plea: Guilty'),
            ('line', 'Date of Order: July 6, 2023'),
            ('line', 'Period of Community Supervision: 18 months'),
            ('line', 'Affirmative finding of family violence: No'),
            ('gap', ''),
            ('para', "The Court, having heard the plea of guilty, finds that the evidence substantiates the Defendant's "
                     'guilt but defers further proceedings without entering an adjudication of guilt, and places the '
                     'Defendant on community supervision for 18 months.'),
            ('line', 'SIGNED on July 6, 2023.'),
            ('sign', 'Judge Presiding (fictional)'),
        ],
    ])
    typed_pdf(os.path.join(d, 'order-of-discharge.pdf'), [
        caption(cause, court, county, NAME) + [
            ('centerb', 'ORDER OF DISCHARGE AND DISMISSAL'),
            ('gap', ''),
            ('para', 'The Defendant, Kofi Mensah, having satisfactorily completed the period of community supervision '
                     'imposed on July 6, 2023 for the offense of Assault - Bodily Injury, is hereby discharged, and the '
                     'proceedings against the Defendant are DISMISSED under Article 42A.111, Code of Criminal Procedure.'),
            ('line', 'SIGNED on January 6, 2025.'),
            ('sign', 'Judge Presiding (fictional)'),
        ],
    ])


def case_duarte():
    """Arrested, prosecutor declined: eligible one year after arrest."""
    d = os.path.join(ROOT, 'duarte-rosa')
    os.makedirs(d, exist_ok=True)
    report = scan_image('CITY POLICE DEPT - ARREST REPORT (FICTIONAL)', [
        ('REPORT NO', 'TEST-26-0725-019'),
        ('NAME', 'DUARTE, ROSA'),
        ('DOB', '12/03/2001'),
        ('ARREST DATE', '07/25/2026'),
        ('ARRESTING AGENCY', 'PASADENA POLICE DEPT'),
        ('COUNTY', 'HARRIS'),
        ('CHARGE', 'THEFT PROPERTY < $100'),
        ('LEVEL', 'CLASS C MISDEMEANOR'),
        ('RELEASE', '07/25/2026 - CITED AND RELEASED'),
    ], seed=53)
    scanned_pdf(os.path.join(d, 'arrest-report.pdf'), [report])
    typed_pdf(os.path.join(d, 'prosecutor-declination.pdf'), [[
        ('centerb', 'OFFICE OF THE CITY ATTORNEY (FICTIONAL)'),
        ('center', 'City of Pasadena, Harris County, Texas - Municipal Prosecution'),
        ('gap', ''),
        ('line', 'August 14, 2026'),
        ('gap', ''),
        ('line', 'Re: Rosa Duarte'),
        ('line', 'Arrest date: July 25, 2026'),
        ('line', 'Arresting agency: Pasadena Police Department'),
        ('line', 'Offense referred: Theft of Property under $100 (Class C Misdemeanor)'),
        ('gap', ''),
        ('centerb', 'NOTICE OF DECLINATION'),
        ('gap', ''),
        ('para', 'After review of the arrest report submitted by the Pasadena Police Department, this office declines to '
                 'prosecute Rosa Duarte for the offense referred above. No complaint will be filed in municipal court '
                 'based on this arrest.'),
        ('sign', 'Assistant City Attorney (fictional)'),
    ]])


def case_cole():
    """Dismissed after pretrial intervention: eligible."""
    d = os.path.join(ROOT, 'cole-ethan')
    os.makedirs(d, exist_ok=True)
    court, county, cause = 'County Criminal Court at Law No. 4', 'Harris', '2455901'
    NAME = 'Ethan Cole'
    booking = scan_image('COUNTY SHERIFF - BOOKING SHEET (FICTIONAL)', [
        ('BOOKING NO', 'TEST-24-0202-088'),
        ('NAME', 'COLE, ETHAN'),
        ('DOB', '06/30/1998'),
        ('ARREST DATE', '02/02/2024'),
        ('ARRESTING AGENCY', 'HARRIS COUNTY SHERIFFS OFFICE'),
        ('CHARGE', 'THEFT $750-$2,500'),
        ('LEVEL', 'CLASS A MISDEMEANOR'),
        ('RELEASE', '02/03/2024 - SURETY BOND'),
    ], seed=54)
    scanned_pdf(os.path.join(d, 'booking-sheet.pdf'), [booking])
    typed_pdf(os.path.join(d, 'information.pdf'), [
        caption(cause, court, county, NAME) + [
            ('centerb', 'INFORMATION'),
            ('gap', ''),
            ('para', 'In the name and by authority of the State of Texas: The undersigned Assistant District Attorney '
                     'of Harris County, Texas, presents in the County Criminal Court at Law No. 4 of Harris County, '
                     'Texas, that in Harris County, Texas, ETHAN COLE, hereafter styled the Defendant, heretofore on or '
                     'about February 2, 2024, did then and there unlawfully appropriate property, namely merchandise, '
                     'owned by the complainant, of the value of at least $750 and under $2,500, with intent to deprive '
                     'the complainant of the property and without the effective consent of the complainant.'),
            ('line', 'Offense: Theft $750-$2,500 (Class A Misdemeanor)'),
            ('line', 'Statute: Penal Code § 31.03(e)(3)'),
            ('line', 'Filed: February 20, 2024'),
            ('sign', 'Assistant District Attorney (fictional)'),
        ],
    ])
    typed_pdf(os.path.join(d, 'order-of-dismissal.pdf'), [
        caption(cause, court, county, NAME) + [
            ('centerb', 'ORDER OF DISMISSAL'),
            ('gap', ''),
            ('para', 'On November 3, 2025, the State moved to dismiss this cause because the Defendant successfully '
                     'completed a pretrial intervention program authorized under Section 76.011, Government Code. The '
                     'motion is GRANTED and this cause is DISMISSED.'),
            ('line', 'SIGNED on November 3, 2025.'),
            ('sign', 'Judge Presiding (fictional)'),
        ],
    ])


def case_holloway():
    """Convicted: not eligible (an expunction exception may apply later)."""
    d = os.path.join(ROOT, 'holloway-grace')
    os.makedirs(d, exist_ok=True)
    typed_pdf(os.path.join(d, 'judgment-of-conviction.pdf'), [
        caption('14-CR-1187', '239th District Court', 'Brazoria', 'Grace Holloway') + [
            ('centerb', 'JUDGMENT OF CONVICTION BY COURT - WAIVER OF JURY TRIAL'),
            ('gap', ''),
            ('line', 'Offense: Forgery of a Government Record'),
            ('line', 'Statute: Penal Code § 32.21(e)'),
            ('line', 'Degree: State Jail Felony'),
            ('line', 'Date of Offense: August 8, 2014'),
            ('line', 'Plea: Guilty'),
            ('line', 'Date Judgment Entered: March 2, 2015'),
            ('line', 'Punishment: 1 year, State Jail Division, Texas Department of Criminal Justice'),
            ('gap', ''),
            ('para', 'The Court, having heard the plea of guilty and the evidence, finds the Defendant, Grace Holloway, '
                     'GUILTY of the offense indicated above and assesses punishment as indicated above.'),
            ('line', 'SIGNED on March 2, 2015.'),
            ('sign', 'Judge Presiding (fictional)'),
        ],
    ])
    dps = scan_image('TEXAS DPS - CRIMINAL HISTORY (FICTIONAL)', [
        ('NAME', 'HOLLOWAY, GRACE'),
        ('DOB', '01/19/1987'),
        ('ARREST DATE', '08/08/2014'),
        ('ARRESTING AGENCY', 'ANGLETON POLICE DEPT'),
        ('OFFENSE', 'FORGERY GOVT RECORD'),
        ('LEVEL', 'STATE JAIL FELONY'),
        ('COURT', '239TH DISTRICT COURT'),
        ('CAUSE NO', '14-CR-1187'),
        ('DISPOSITION', 'CONVICTED 03/02/2015'),
    ], seed=55)
    scanned_pdf(os.path.join(d, 'dps-criminal-history.pdf'), [dps])


def case_ortega():
    """Two arrests: DWI deferred and discharged, possession dismissed."""
    d = os.path.join(ROOT, 'ortega-luis')
    os.makedirs(d, exist_ok=True)
    dps = scan_image('TEXAS DPS - CRIMINAL HISTORY (FICTIONAL)', [
        ('NAME', 'ORTEGA, LUIS'),
        ('DOB', '10/11/1992'),
        (None, 'ARREST 1'),
        ('ARREST DATE', '10/05/2019'),
        ('ARRESTING AGENCY', 'GALVESTON POLICE DEPT'),
        ('OFFENSE', 'DRIVING WHILE INTOXICATED'),
        ('LEVEL', 'CLASS B MISDEMEANOR'),
        ('DISPOSITION', 'DEFERRED ADJ 01/10/2020'),
        (None, 'ARREST 2'),
        ('ARREST DATE', '08/19/2023'),
        ('ARRESTING AGENCY', 'TEXAS CITY POLICE DEPT'),
        ('OFFENSE', 'POSS CS PG 1 < 1G'),
        ('LEVEL', 'STATE JAIL FELONY'),
        ('DISPOSITION', 'DISMISSED 03/01/2024'),
    ], seed=56)
    scanned_pdf(os.path.join(d, 'dps-criminal-history.pdf'), [dps])
    court, county, cause = 'County Court at Law No. 1', 'Galveston', 'MD-0091-2020'
    NAME = 'Luis Ortega'
    typed_pdf(os.path.join(d, 'dwi-deferred-order.pdf'), [
        caption(cause, court, county, NAME) + [
            ('centerb', 'ORDER OF DEFERRED ADJUDICATION'),
            ('gap', ''),
            ('line', 'Offense: Driving While Intoxicated'),
            ('line', 'Statute: Penal Code § 49.04'),
            ('line', 'Degree: Class B Misdemeanor'),
            ('line', 'Date of Offense: October 5, 2019'),
            ('line', 'Plea: Nolo Contendere'),
            ('line', 'Date of Order: January 10, 2020'),
            ('line', 'Period of Community Supervision: 12 months'),
            ('line', 'Alcohol concentration: 0.11'),
            ('line', 'Ignition interlock: Not required'),
            ('gap', ''),
            ('para', "The Court finds that the evidence substantiates the Defendant's guilt but defers further "
                     'proceedings without entering an adjudication of guilt, and places the Defendant on community '
                     'supervision for 12 months.'),
            ('line', 'SIGNED on January 10, 2020.'),
            ('sign', 'Judge Presiding (fictional)'),
        ],
    ])
    typed_pdf(os.path.join(d, 'dwi-discharge.pdf'), [
        caption(cause, court, county, NAME) + [
            ('centerb', 'ORDER OF DISCHARGE AND DISMISSAL'),
            ('gap', ''),
            ('para', 'The Defendant, Luis Ortega, having satisfactorily completed the period of community supervision '
                     'imposed on January 10, 2020 for the offense of Driving While Intoxicated, is hereby discharged, '
                     'and the proceedings against the Defendant are DISMISSED.'),
            ('line', 'SIGNED on January 11, 2021.'),
            ('sign', 'Judge Presiding (fictional)'),
        ],
    ])
    typed_pdf(os.path.join(d, 'possession-dismissal.pdf'), [
        caption('23-CR-2210', '56th District Court', 'Galveston', 'Luis Ortega') + [
            ('centerb', 'ORDER OF DISMISSAL'),
            ('gap', ''),
            ('line', 'Offense: Possession of a Controlled Substance, Penalty Group 1, less than 1 gram'),
            ('line', 'Statute: Health and Safety Code § 481.115(b)'),
            ('line', 'Degree: State Jail Felony'),
            ('line', 'Date of Offense: August 19, 2023'),
            ('line', 'Indictment filed: September 12, 2023'),
            ('gap', ''),
            ('para', 'On March 1, 2024, the State moved to dismiss this cause for the following reason: insufficient '
                     'evidence; the laboratory was unable to confirm the substance. The motion is GRANTED and this '
                     'cause is DISMISSED.'),
            ('line', 'SIGNED on March 1, 2024.'),
            ('sign', 'Judge Presiding (fictional)'),
        ],
    ])


if __name__ == '__main__':
    case_bell()
    case_mensah()
    case_duarte()
    case_cole()
    case_holloway()
    case_ortega()
    for root, _, files in os.walk(ROOT):
        for f in sorted(files):
            p = os.path.join(root, f)
            print('%-58s %6.0f KB' % (os.path.relpath(p, ROOT), os.path.getsize(p) / 1024))
