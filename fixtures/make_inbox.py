"""Make fictional inbox case folders of PDFs for the case-document reader.

Every person, cause number and event here is made up. Each page carries a
"FICTIONAL TEST DOCUMENT" footer so nothing can pass for a real record.

Run: python fixtures/make_inbox.py
"""
import os
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from make_fixtures import typed_pdf, caption, scan_image, scanned_pdf
from make_firm import intake_sheet_pdf, intake_facts, write_truth

ROOT = os.path.join(os.path.dirname(os.path.abspath(__file__)), 'inbox')
TRUTH = os.path.join(os.path.dirname(os.path.abspath(__file__)), 'truth')


def _doc_facts(file, doc_type, rows):
    return [{'file': file, 'docType': doc_type, 'field': k, 'value': v} for k, v in rows]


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
    intake_sheet_pdf(os.path.join(d, 'intake-sheet.pdf'), 'Marcus Bell', '1990-09-14', 'male', 'Black',
                     '99510283', '000-44-6192', '1917 Post Oak Bend, Conroe, TX 77302')
    c = {'id': 'bell-marcus', 'name': 'Marcus Bell', 'dob': '1990-09-14', 'sex': 'male', 'race': 'Black',
         'dl': '99510283', 'ssn': '000-44-6192', 'address': '1917 Post Oak Bend, Conroe, TX 77302'}
    write_truth(os.path.join(TRUTH, 'bell-marcus.json'), {
        'caseId': 'bell-marcus',
        'note': 'Assault arrest acquitted at trial: a scanned booking sheet and a typed judgment of acquittal.',
        'expected': 'Expunction eligible since 2016-05-10: acquitted at trial (art. 55A.002).',
        'documents': [
            {'file': 'booking-sheet.pdf', 'pages': [1], 'docType': 'booking_sheet'},
            {'file': 'judgment-of-acquittal.pdf', 'pages': [1], 'docType': 'acquittal_judgment'},
            {'file': 'intake-sheet.pdf', 'pages': [1], 'docType': 'intake_sheet'},
        ],
        'facts': _doc_facts('booking-sheet.pdf', 'booking_sheet', [
            ('person_name', 'Marcus Bell'), ('date_of_birth', '1990-09-14'), ('arrest_date', '2015-11-03'),
            ('arresting_agency', 'Conroe Police Dept'), ('booking_number', 'TEST-15-1103-114'),
            ('offense', 'Assault Causes Bodily Injury'), ('offense_level', 'class_a')])
        + _doc_facts('judgment-of-acquittal.pdf', 'acquittal_judgment', [
            ('person_name', 'Marcus Bell'), ('cause_number', '15-08841'), ('court', 'County Court at Law No. 3'),
            ('county', 'Montgomery'), ('offense', 'Assault Causes Bodily Injury'),
            ('disposition', 'acquitted'), ('disposition_date', '2016-05-10')])
        + intake_facts('intake-sheet.pdf', c),
        'expectedResult': {'status': 'eligible', 'remedy': 'expunction', 'eligibleOn': '2016-05-10', 'rule': '55A.002'},
    })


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
    intake_sheet_pdf(os.path.join(d, 'intake-sheet.pdf'), NAME, '1994-02-27', 'male', 'Black',
                     '99471358', '000-38-5270', '6309 Copper Kettle Lane, Houston, TX 77021')
    c = {'id': 'mensah-kofi', 'name': NAME, 'dob': '1994-02-27', 'sex': 'male', 'race': 'Black',
         'dl': '99471358', 'ssn': '000-38-5270', 'address': '6309 Copper Kettle Lane, Houston, TX 77021'}
    write_truth(os.path.join(TRUTH, 'mensah-kofi.json'), {
        'caseId': 'mensah-kofi',
        'note': 'Class A assault on deferred adjudication (no family violence finding), discharged: a scanned booking sheet, a typed deferred order and a typed discharge order.',
        'expected': 'Nondisclosure waiting until 2027-01-06: deferred adjudication for a listed-chapter misdemeanor, two years after the discharge on 2025-01-06 (Gov\'t Code § 411.0725). Expunction not eligible.',
        'documents': [
            {'file': 'booking-sheet.pdf', 'pages': [1], 'docType': 'booking_sheet'},
            {'file': 'order-of-deferred-adjudication.pdf', 'pages': [1], 'docType': 'deferred_adjudication_order'},
            {'file': 'order-of-discharge.pdf', 'pages': [1], 'docType': 'discharge_order'},
            {'file': 'intake-sheet.pdf', 'pages': [1], 'docType': 'intake_sheet'},
        ],
        'facts': _doc_facts('booking-sheet.pdf', 'booking_sheet', [
            ('person_name', NAME), ('date_of_birth', '1994-02-27'), ('arrest_date', '2023-04-02'),
            ('arresting_agency', 'Houston Police Dept'), ('booking_number', 'TEST-23-0402-207'),
            ('offense', 'Assault - Bodily Injury'), ('offense_level', 'class_a')])
        + _doc_facts('order-of-deferred-adjudication.pdf', 'deferred_adjudication_order', [
            ('person_name', NAME), ('cause_number', cause), ('court', court), ('county', county),
            ('offense', 'Assault - Bodily Injury'), ('statute', 'Penal Code § 22.01(a)(1)'),
            ('offense_level', 'class_a'), ('offense_date', '2023-04-02'), ('plea', 'Guilty'),
            ('plea_date', '2023-07-06'), ('supervision_period', '18 months'),
            ('disposition', 'deferred_adjudication'), ('disposition_date', '2023-07-06')])
        + _doc_facts('order-of-discharge.pdf', 'discharge_order', [
            ('person_name', NAME), ('cause_number', cause), ('court', court), ('county', county),
            ('offense', 'Assault - Bodily Injury'), ('disposition', 'discharged'),
            ('disposition_date', '2025-01-06')])
        + intake_facts('intake-sheet.pdf', c),
        'expectedResult': {'status': 'waiting', 'remedy': 'nondisclosure', 'eligibleOn': '2027-01-06', 'rule': '411.0725'},
    })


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
    intake_sheet_pdf(os.path.join(d, 'intake-sheet.pdf'), 'Rosa Duarte', '2001-12-03', 'female', 'Hispanic',
                     '99127604', '000-55-8031', '2819 Saltgrass Way, Pasadena, TX 77502')
    c = {'id': 'duarte-rosa', 'name': 'Rosa Duarte', 'dob': '2001-12-03', 'sex': 'female', 'race': 'Hispanic',
         'dl': '99127604', 'ssn': '000-55-8031', 'address': '2819 Saltgrass Way, Pasadena, TX 77502'}
    write_truth(os.path.join(TRUTH, 'duarte-rosa.json'), {
        'caseId': 'duarte-rosa',
        'note': 'Class C theft arrest with a scanned arrest report and a typed prosecutor declination.',
        'expected': 'Expunction waiting until 2027-01-21: no charge filed for a Class C offense, 180 days after the arrest on 2026-07-25 (art. 55A.052(a)(1)).',
        'documents': [
            {'file': 'arrest-report.pdf', 'pages': [1], 'docType': 'booking_sheet'},
            {'file': 'prosecutor-declination.pdf', 'pages': [1], 'docType': 'charge_declined'},
            {'file': 'intake-sheet.pdf', 'pages': [1], 'docType': 'intake_sheet'},
        ],
        'facts': _doc_facts('arrest-report.pdf', 'booking_sheet', [
            ('person_name', 'Rosa Duarte'), ('date_of_birth', '2001-12-03'), ('arrest_date', '2026-07-25'),
            ('arresting_agency', 'Pasadena Police Dept'), ('booking_number', 'TEST-26-0725-019'),
            ('offense', 'Theft Property < $100'), ('offense_level', 'class_c')])
        + _doc_facts('prosecutor-declination.pdf', 'charge_declined', [
            ('person_name', 'Rosa Duarte'), ('arrest_date', '2026-07-25'),
            ('arresting_agency', 'Pasadena Police Department'), ('county', 'Harris'),
            ('offense', 'Theft of Property under $100'), ('offense_level', 'class_c'),
            ('disposition', 'not_filed'), ('disposition_date', '2026-08-14')])
        + intake_facts('intake-sheet.pdf', c),
        'expectedResult': {'status': 'waiting', 'remedy': 'expunction', 'eligibleOn': '2027-01-21', 'rule': '55A.052'},
    })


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
    intake_sheet_pdf(os.path.join(d, 'intake-sheet.pdf'), NAME, '1998-06-30', 'male', 'White',
                     '99308274', '000-61-2495', '1502 Live Oak Trace, Houston, TX 77008')
    c = {'id': 'cole-ethan', 'name': NAME, 'dob': '1998-06-30', 'sex': 'male', 'race': 'White',
         'dl': '99308274', 'ssn': '000-61-2495', 'address': '1502 Live Oak Trace, Houston, TX 77008'}
    write_truth(os.path.join(TRUTH, 'cole-ethan.json'), {
        'caseId': 'cole-ethan',
        'note': 'Theft arrest dismissed after pretrial intervention: a scanned booking sheet, a typed information and a typed dismissal order.',
        'expected': 'Expunction eligible since 2025-11-03: dismissed after completing a pretrial intervention program (art. 55A.053).',
        'documents': [
            {'file': 'booking-sheet.pdf', 'pages': [1], 'docType': 'booking_sheet'},
            {'file': 'information.pdf', 'pages': [1], 'docType': 'charging_instrument'},
            {'file': 'order-of-dismissal.pdf', 'pages': [1], 'docType': 'dismissal_order'},
            {'file': 'intake-sheet.pdf', 'pages': [1], 'docType': 'intake_sheet'},
        ],
        'facts': _doc_facts('booking-sheet.pdf', 'booking_sheet', [
            ('person_name', NAME), ('date_of_birth', '1998-06-30'), ('arrest_date', '2024-02-02'),
            ('arresting_agency', 'Harris County Sheriffs Office'), ('booking_number', 'TEST-24-0202-088'),
            ('offense', 'Theft $750-$2,500'), ('offense_level', 'class_a')])
        + _doc_facts('information.pdf', 'charging_instrument', [
            ('person_name', NAME), ('cause_number', cause), ('court', court), ('county', county),
            ('offense', 'Theft $750-$2,500'), ('statute', 'Penal Code § 31.03(e)(3)'),
            ('offense_level', 'class_a'), ('offense_date', '2024-02-02'), ('filing_date', '2024-02-20')])
        + _doc_facts('order-of-dismissal.pdf', 'dismissal_order', [
            ('person_name', NAME), ('cause_number', cause), ('court', court), ('county', county),
            ('disposition', 'dismissed'), ('disposition_date', '2025-11-03'),
            ('dismissal_reason', 'the Defendant successfully completed a pretrial intervention program authorized under Section 76.011, Government Code')])
        + intake_facts('intake-sheet.pdf', c),
        'expectedResult': {'status': 'eligible', 'remedy': 'expunction', 'eligibleOn': '2025-11-03', 'rule': '55A.053'},
    })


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
    intake_sheet_pdf(os.path.join(d, 'intake-sheet.pdf'), 'Grace Holloway', '1987-01-19', 'female', 'White',
                     '99684510', '000-29-4673', '1207 Cedar Post Drive, Angleton, TX 77515')
    c = {'id': 'holloway-grace', 'name': 'Grace Holloway', 'dob': '1987-01-19', 'sex': 'female', 'race': 'White',
         'dl': '99684510', 'ssn': '000-29-4673', 'address': '1207 Cedar Post Drive, Angleton, TX 77515'}
    write_truth(os.path.join(TRUTH, 'holloway-grace.json'), {
        'caseId': 'holloway-grace',
        'note': 'State jail forgery conviction: a typed judgment of conviction and a scanned DPS criminal history.',
        'expected': 'Not eligible for either remedy: a felony conviction bars expunction and nondisclosure.',
        'documents': [
            {'file': 'judgment-of-conviction.pdf', 'pages': [1], 'docType': 'judgment_of_conviction'},
            {'file': 'dps-criminal-history.pdf', 'pages': [1], 'docType': 'dps_criminal_history'},
            {'file': 'intake-sheet.pdf', 'pages': [1], 'docType': 'intake_sheet'},
        ],
        'facts': _doc_facts('judgment-of-conviction.pdf', 'judgment_of_conviction', [
            ('person_name', 'Grace Holloway'), ('cause_number', '14-CR-1187'), ('court', '239th District Court'),
            ('county', 'Brazoria'), ('offense', 'Forgery of a Government Record'),
            ('statute', 'Penal Code § 32.21(e)'), ('offense_level', 'state_jail'),
            ('offense_date', '2014-08-08'), ('plea', 'Guilty'), ('disposition', 'convicted'),
            ('disposition_date', '2015-03-02'),
            ('sentence', '1 year, State Jail Division, Texas Department of Criminal Justice')])
        + _doc_facts('dps-criminal-history.pdf', 'dps_criminal_history', [
            ('person_name', 'Grace Holloway'), ('date_of_birth', '1987-01-19'), ('arrest_date', '2014-08-08'),
            ('arresting_agency', 'Angleton Police Dept'), ('offense', 'Forgery Govt Record'),
            ('offense_level', 'state_jail'), ('disposition', 'convicted'), ('disposition_date', '2015-03-02')])
        + intake_facts('intake-sheet.pdf', c),
        'expectedResult': {'status': 'not_eligible', 'remedy': 'expunction', 'eligibleOn': None, 'rule': '55A.051'},
    })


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
    intake_sheet_pdf(os.path.join(d, 'intake-sheet.pdf'), 'Luis Ortega', '1992-10-11', 'male', 'Hispanic',
                     '99250943', '000-84-7361', '3308 Bayou Vista Drive, Texas City, TX 77590')
    c = {'id': 'ortega-luis', 'name': 'Luis Ortega', 'dob': '1992-10-11', 'sex': 'male', 'race': 'Hispanic',
         'dl': '99250943', 'ssn': '000-84-7361', 'address': '3308 Bayou Vista Drive, Texas City, TX 77590'}
    dps_facts = []
    for field, value, group in [
        ('person_name', 'Luis Ortega', 1), ('date_of_birth', '1992-10-11', 1),
        ('arrest_date', '2019-10-05', 1), ('arresting_agency', 'Galveston Police Dept', 1),
        ('offense', 'Driving While Intoxicated', 1), ('offense_level', 'class_b', 1),
        ('disposition', 'deferred_adjudication', 1), ('disposition_date', '2020-01-10', 1),
        ('arrest_date', '2023-08-19', 2), ('arresting_agency', 'Texas City Police Dept', 2),
        ('offense', 'Poss CS PG 1 < 1G', 2), ('offense_level', 'state_jail', 2),
        ('disposition', 'dismissed', 2), ('disposition_date', '2024-03-01', 2),
    ]:
        dps_facts.append({'file': 'dps-criminal-history.pdf', 'docType': 'dps_criminal_history',
                          'field': field, 'value': value, 'group': group})
    write_truth(os.path.join(TRUTH, 'ortega-luis.json'), {
        'caseId': 'ortega-luis',
        'note': 'Two arrests in one scanned DPS history: DWI on deferred adjudication discharged, and a later possession charge dismissed for insufficient evidence.',
        'expected': 'Arrest 1 (DWI): nondisclosure eligible since 2023-01-11, two years after the discharge (Gov\'t Code § 411.0726). Arrest 2 (possession): expunction under the limitations route needs review (art. 55A.054).',
        'documents': [
            {'file': 'dps-criminal-history.pdf', 'pages': [1], 'docType': 'dps_criminal_history'},
            {'file': 'dwi-deferred-order.pdf', 'pages': [1], 'docType': 'deferred_adjudication_order'},
            {'file': 'dwi-discharge.pdf', 'pages': [1], 'docType': 'discharge_order'},
            {'file': 'possession-dismissal.pdf', 'pages': [1], 'docType': 'dismissal_order'},
            {'file': 'intake-sheet.pdf', 'pages': [1], 'docType': 'intake_sheet'},
        ],
        'facts': dps_facts
        + _doc_facts('dwi-deferred-order.pdf', 'deferred_adjudication_order', [
            ('person_name', 'Luis Ortega'), ('cause_number', cause), ('court', court), ('county', county),
            ('offense', 'Driving While Intoxicated'), ('statute', 'Penal Code § 49.04'),
            ('offense_level', 'class_b'), ('offense_date', '2019-10-05'), ('plea', 'Nolo Contendere'),
            ('plea_date', '2020-01-10'), ('supervision_period', '12 months'),
            ('disposition', 'deferred_adjudication'), ('disposition_date', '2020-01-10')])
        + _doc_facts('dwi-discharge.pdf', 'discharge_order', [
            ('person_name', 'Luis Ortega'), ('cause_number', cause), ('court', court), ('county', county),
            ('offense', 'Driving While Intoxicated'), ('disposition', 'discharged'),
            ('disposition_date', '2021-01-11')])
        + _doc_facts('possession-dismissal.pdf', 'dismissal_order', [
            ('person_name', 'Luis Ortega'), ('cause_number', '23-CR-2210'), ('court', '56th District Court'),
            ('county', 'Galveston'), ('offense', 'Possession of a Controlled Substance, Penalty Group 1, less than 1 gram'),
            ('statute', 'Health and Safety Code § 481.115(b)'), ('offense_level', 'state_jail'),
            ('offense_date', '2023-08-19'), ('filing_date', '2023-09-12'),
            ('disposition', 'dismissed'), ('disposition_date', '2024-03-01'),
            ('dismissal_reason', 'insufficient evidence; the laboratory was unable to confirm the substance')])
        + intake_facts('intake-sheet.pdf', c),
        'expectedResult': {'status': 'eligible', 'remedy': 'nondisclosure', 'eligibleOn': '2023-01-11', 'rule': '411.0726'},
    })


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
