"""Every sample client in one shape, for make_cases.py.

The 38 firm clients come from firm_clients.py; the 15 older clients (four plain, five hard, six inbox)
are written out here. Every person, number, official and event is invented. What happened in each case
(arrests, charges, outcomes, dates, the expected answer) is the same as before the papers were rebuilt
on official blanks; only how the papers look changed.

A client: id, name, dob, sex, race, dl, ssn, address, folder ('cases' or 'inbox'), arrests, expected
(one sentence), result (the judge's expected result). An arrest: date, agency, county, booking (or None),
charges. A charge: offense (as the court papers say it), officer (as the arresting officer writes it),
statute, level, offense_date, cause, court, filing_date, outcome.
"""
import hashlib

from firm_clients import CLIENTS as FIRM_CLIENTS
from make_firm import expected_result, expected_sentence


def _h(*parts):
    return int(hashlib.sha1(':'.join(str(p) for p in parts).encode('utf-8')).hexdigest(), 16)


# ---------- outcomes ----------

def acquitted(date):
    return {'kind': 'acquitted', 'date': date}


def declined(date, office=None):
    return {'kind': 'declined', 'date': date, 'office': office}


def dismissed(date, reason, box='other', why=None):
    """box: the motion's reason box (evidence, convicted, other). why: what the explanation lines say."""
    return {'kind': 'dismissed', 'date': date, 'reason': reason, 'box': box, 'why': why}


def deferred(plea, plea_date, period, discharge_date, findings=None):
    return {'kind': 'deferred', 'plea': plea, 'plea_date': plea_date, 'period': period,
            'discharge_date': discharge_date, 'findings': findings}


def convicted(date, plea, sentence):
    return {'kind': 'convicted', 'date': date, 'plea': plea, 'sentence': sentence}


def pending():
    return {'kind': 'pending'}


def charge(offense, statute, level, offense_date, outcome, cause=None, court=None, filing_date=None, officer=None):
    return {'offense': offense, 'statute': statute, 'level': level, 'offense_date': offense_date,
            'outcome': outcome, 'cause': cause, 'court': court, 'filing_date': filing_date,
            'officer': officer or officer_literal(offense)}


def arrest(date, agency, county, charges, booking=None):
    return {'date': date, 'agency': agency, 'county': county, 'charges': charges, 'booking': booking}


def client(cid, name, dob, sex, race, dl, ssn, address, folder, arrests, expected, result):
    return {'id': cid, 'name': name, 'dob': dob, 'sex': sex, 'race': race, 'dl': dl, 'ssn': ssn,
            'address': address, 'folder': folder, 'arrests': arrests, 'expected': expected, 'result': result}


# ---------- how officers and DPS write offenses ----------

OFFICER = {
    'Assault Causing Bodily Injury': 'ASSAULT CAUSES BODILY INJ',
    'Unlawful Carry of a Weapon': 'UNL CARRY WEAPON',
    'Theft of Property >= $750 < $2,500': 'THEFT PROP >=$750<$2,500',
    'Theft of Property >= $100 < $750': 'THEFT PROP >=$100<$750',
    'Theft of Property under $100': 'THEFT PROP <$100',
    'Driving While Intoxicated': 'DWI',
    'Criminal Mischief >= $750 < $2,500': 'CRIM MISCHIEF >=$750<$2,500',
    'Criminal Mischief >= $100 < $750': 'CRIM MISCHIEF >=$100<$750',
    'Burglary of a Building': 'BURGLARY OF BUILDING',
    'Burglary of a Habitation': 'BURGLARY OF HABITATION',
    'Possession of a Controlled Substance, Penalty Group 1, less than 1 gram': 'POSS CS PG 1 <1G',
    'Criminal Trespass': 'CRIMINAL TRESPASS',
    'Possession of Marijuana < 2 oz': 'POSS MARIJ <2OZ',
    'Violation of Protective Order': 'VIOL PROTECTIVE ORDER',
    'Injury to a Child': 'INJURY TO CHILD',
}


def officer_literal(offense):
    return OFFICER.get(offense, offense.upper())


# DPS offense codes (made up, 8 digits like the real ones).
OFFENSE_CODE = {
    'ASSAULT': '13150005', 'CARRY': '52030004', 'THEFT': '23990020', 'DWI': '54040001', 'DRIVING': '54040001',
    'MISCHIEF': '29990003', 'BURGLARY': '22990001', 'POSS CS': '35990017', 'TRESPASS': '57070001',
    'MARIJ': '35620005', 'PROTECTIVE': '73990009', 'INJURY': '13990011', 'EVADING': '48010004', 'FORGERY': '25990012',
}


def offense_code(officer):
    for k, v in OFFENSE_CODE.items():
        if k in officer.upper():
            return v
    return '99990000'


LEVEL_LABEL = {
    'capital': 'Capital Felony', 'felony_1': 'First-Degree Felony', 'felony_2': 'Second-Degree Felony',
    'felony_3': 'Third-Degree Felony', 'state_jail': 'State Jail Felony',
    'class_a': 'Class A Misdemeanor', 'class_b': 'Class B Misdemeanor', 'class_c': 'Class C Misdemeanor',
}
FELONY = {'capital', 'felony_1', 'felony_2', 'felony_3', 'state_jail'}
DPS_LEVEL = {'felony_1': 'F1', 'felony_2': 'F2', 'felony_3': 'F3', 'state_jail': 'FS', 'capital': 'FX',
             'class_a': 'MA', 'class_b': 'MB', 'class_c': 'MC'}
CR43_LEVEL = {'felony_1': '1', 'felony_2': '2', 'felony_3': '3', 'state_jail': 'S', 'capital': 'X',
              'class_a': 'A', 'class_b': 'B', 'class_c': 'C'}


# ---------- counties, agencies, ORIs ----------

COUNTY_CODE = {'Harris': '101', 'Dallas': '057', 'Bexar': '015', 'Travis': '227', 'Fort Bend': '079',
               'Galveston': '084', 'Jefferson': '123', 'Brazoria': '020', 'Montgomery': '170'}
COUNTY_SEAT = {'Harris': 'Houston', 'Dallas': 'Dallas', 'Bexar': 'San Antonio', 'Travis': 'Austin',
               'Fort Bend': 'Richmond', 'Galveston': 'Galveston', 'Jefferson': 'Beaumont', 'Brazoria': 'Angleton',
               'Montgomery': 'Conroe'}
CITY_PD = ['Houston', 'Pasadena', 'Baytown', 'Dallas', 'Garland', 'San Antonio', 'Austin', 'Sugar Land', 'Missouri City',
           'Richmond', 'Galveston', 'Texas City', 'League City', 'Beaumont', 'Port Arthur', 'Angleton', 'Lake Jackson',
           'Pearland', 'Conroe']


def agency_ori(agency, county):
    cc = COUNTY_CODE[county]
    if 'Sheriff' in agency:
        return 'TX%s0000' % cc
    city = agency.replace(' Police Department', '')
    n = CITY_PD.index(city) + 1 if city in CITY_PD else 50
    return 'TX%s0%02d00' % (cc, n % 100)


def prosecutor_ori(county):
    return 'TX%s015A' % COUNTY_CODE[county]


def court_ori(county, court):
    return 'TX%s0%02dJ' % (COUNTY_CODE[county], 10 + _h(court) % 80)


def prosecutor_office(county, level):
    """Who prosecutes in that county. Travis County Attorney takes misdemeanors; some counties have a Criminal DA."""
    if county == 'Travis' and level not in FELONY:
        return 'Travis County Attorney', 'County Attorney'
    if county in ('Galveston', 'Jefferson', 'Brazoria', 'Bexar', 'Dallas'):
        return '%s County Criminal District Attorney' % county, 'Criminal District Attorney'
    return '%s County District Attorney' % county, 'District Attorney'


def clerk_title(county, court):
    """District courts file with the District Clerk; Harris County's District Clerk also keeps the county criminal courts at law."""
    return 'District Clerk' if ('District' in court or county == 'Harris') else 'County Clerk'


# ---------- invented officials ----------

FIRST = ['Alan', 'Beatriz', 'Carl', 'Dolores', 'Everett', 'Fiona', 'Gordon', 'Hazel', 'Irving', 'Joan', 'Kendall',
         'Lorena', 'Morris', 'Nadine', 'Orville', 'Paula', 'Quentin', 'Rosalind', 'Stuart', 'Thea', 'Ulysses', 'Vera',
         'Warren', 'Yolanda', 'Zane', 'Mirela', 'Dashiell', 'Inga', 'Royce', 'Celestine']
LAST = ['Abernathy', 'Bramwell', 'Calloway', 'Delacroix', 'Eckhart', 'Fairbanks', 'Gallardo', 'Hensley', 'Iverson',
        'Jessup', 'Kessler', 'Lindgren', 'Marchetti', 'Northcutt', 'Okonkwo', 'Prewitt', 'Quarles', 'Rutledge',
        'Stanhope', 'Thackeray', 'Underhill', 'Valdivia', 'Whitcombe', 'Yarborough', 'Zelinski', 'Ashbury', 'Crowder',
        'Dunleavy', 'Elmendorf', 'Haverford']


def person(*key):
    n = _h('person', *key)
    return '%s %s' % (FIRST[n % len(FIRST)], LAST[(n // 31) % len(LAST)])


def judge(court, county):
    return person('judge', court, county)


def clerk(county, title):
    return person('clerk', county, title)


# ---------- SIDs, TRNs, aliases ----------

def sid(cid):
    return 'TX%08d' % (_h('sid', cid) % 100000000)


def trn(cid, k):
    return '9%09d' % (_h('trn', cid, k) % 1000000000)


ALIASES = {
    'hargrove-daniel': 'Danny Hargrove',
    'ashford-simone': 'Simone Ashford-Boyd, Simone Boyd',
    'tolliver-marcus': 'Marc Tolliver, Marcus D. Tolliver',
    'okafor-malik': 'Malik K. Okafor',
    'fletcher-naomi': 'Naomi Fletcher-Grant',
    'garza-emilio': 'Emilio Garza Jr., Milo Garza',
    'pacheco-veronica': 'Veronica Pacheco-Ruiz, Ronnie Pacheco',
    'stroud-wesley': 'Wes Stroud',
    'holloway-grace': 'Grace Holloway-Dean',
    'ortega-luis': 'Luis A. Ortega, Luis Ortega-Ramos',
}


# ---------- the firm clients ----------

def _box(reason):
    r = reason.lower()
    if r.startswith('insufficient evidence') or r.startswith('the evidence is insufficient'):
        return 'evidence'
    return 'other'


def _from_firm(c):
    a = c['arrest']
    o = a['outcome']
    r = c['route']
    if r == 'acquitted':
        out = acquitted(o['disposition_date'])
    elif r == 'no_charge':
        out = declined(o['decline_date'])
    elif r in ('dismissed_grounds', 'dismissed_other'):
        reason = o['dismissal_reason']
        why = None
        if reason.startswith('insufficient evidence; '):
            why = reason[len('insufficient evidence; '):]
        out = dismissed(o['dismissal_date'], reason, _box(reason), why)
    elif r in ('deferred_misdemeanor', 'deferred_felony', 'deferred_dwi', 'barred_nondisclosure'):
        findings = None
        if a['statute'].startswith('Penal Code § 22.01'):
            findings = 'No affirmative finding of family violence (Art. 42A.504(b)).'
        out = deferred(o['plea'], o['plea_date'], o['supervision_period'], o['discharge_date'], findings)
    elif r in ('conviction_misdemeanor', 'felony_conviction'):
        out = convicted(o['judgment_date'], o['plea'], o['sentence'])
    elif r == 'missing_outcome':
        out = pending()
    else:
        raise ValueError(r)
    res, on = expected_result(c)
    ch = charge(a['offense'], a['statute'], a['level'], a['offense_date'], out, a['cause'], a['court'], a['filing_date'])
    return client(c['id'], c['name'], c['dob'], c['sex'], c['race'], c['dl'], c['ssn'], c['address'], c['folder'],
                  [arrest(a['date'], a['agency'], a['county'], [ch], a['booking'])],
                  expected_sentence(c, res, on), res)


# ---------- the 15 older clients ----------

def _r(status, remedy, on, rule):
    return {'status': status, 'remedy': remedy, 'eligibleOn': on, 'rule': rule}


OLDER = [
    client('okafor-malik', 'Malik Okafor', '1994-06-09', 'male', 'Black', '99031247', '000-31-7742',
           '5214 Windmill Run, Houston, TX 77040', 'cases',
           [arrest('2021-03-04', 'Houston Police Department', 'Harris', [
               charge('Theft of Property >= $100 < $750', 'Penal Code § 31.03(e)(2)(A)', 'class_b', '2021-03-04',
                      dismissed('2021-08-12', 'The evidence is insufficient to prove the case beyond a reasonable doubt',
                                'evidence', 'The evidence is insufficient to prove the case beyond a reasonable doubt.'),
                      '2389117', 'County Criminal Court at Law No. 9', '2021-03-05')], 'TEST-21-0304-118')],
           'Expunction eligible since 2023-08-12: dismissed for insufficient evidence (not a 55A.053 reason), so misdemeanor limitations ran from the offense date, with the pending time left out (art. 55A.054).',
           _r('eligible', 'expunction', '2023-08-12', '55A.054')),
    client('ferreira-sam', 'Sam Ferreira', '1990-01-27', 'male', 'White', '99186402', '000-58-3107',
           '1408 Magnolia Bend, Conroe, TX 77301', 'cases',
           [arrest('2018-08-20', 'Conroe Police Department', 'Montgomery', [
               charge('Possession of Marijuana < 2 oz', 'Health and Safety Code § 481.121(b)(1)', 'class_b', '2018-08-20',
                      deferred('Guilty', '2018-11-02', '12 months', '2019-11-04'),
                      '18-331206', 'County Court at Law No. 4')], 'TEST-18-0820-044')],
           "Nondisclosure eligible since 2019-11-04: nonviolent misdemeanor on deferred adjudication, discharged after more than 180 days (Gov't Code § 411.072). Expunction not eligible.",
           _r('eligible', 'nondisclosure', '2019-11-04', '411.072')),
    client('sato-hana', 'Hana Sato', '1988-11-30', 'female', 'Asian', '99374126', '000-66-4821',
           '2814 Harbor Light Lane, Galveston, TX 77550', 'cases',
           [arrest('2019-10-06', 'Galveston Police Department', 'Galveston', [
               charge('Driving While Intoxicated', 'Penal Code § 49.04', 'class_b', '2019-10-06',
                      convicted('2020-02-10', 'Guilty', '3 days county jail, $750 fine'),
                      'MD-0412-2019', 'County Court at Law No. 2'),
               charge('Evading Arrest or Detention', 'Penal Code § 38.04', 'class_a', '2019-10-06',
                      dismissed('2020-02-10', 'the Defendant was convicted in another case, Cause No. MD-0412-2019, arising from the same arrest',
                                'convicted', 'The Defendant was convicted in another case, Cause No. MD-0412-2019, arising from the same arrest.'),
                      'MD-0413-2019', 'County Court at Law No. 2', officer='EVADING ARREST/DETENTION'),
           ], 'TEST-19-1006-207')],
           "Nondisclosure eligible since 2025-02-10: Class B DWI conviction without community supervision, five years after the judgment (Gov't Code § 411.0736). Expunction not eligible.",
           _r('eligible', 'nondisclosure', '2025-02-10', '411.0736')),
    client('raman-priya', 'Priya Raman', '1997-04-22', 'female', 'Asian', '99263054', '000-72-5968',
           '3407 Riverstone Loop, Sugar Land, TX 77479', 'cases',
           [arrest('2025-12-18', 'Sugar Land Police Department', 'Fort Bend', [
               charge('Criminal Trespass', 'Penal Code § 30.05', 'class_b', '2025-12-18', declined('2026-01-09'))],
               'TEST-25-1218-061')],
           'Expunction waiting until 2026-12-18: no charge filed for a Class B misdemeanor, one year after the arrest on 2025-12-18 (art. 55A.052(a)(2)).',
           _r('waiting', 'expunction', '2026-12-18', '55A.052')),
    client('nguyen-tasha', 'Tasha Nguyen', '1995-05-02', 'female', 'Asian', '99240751', '000-36-8152',
           '2615 Saltgrass Way, Houston, TX 77025', 'cases',
           [arrest('2021-09-17', 'Houston Police Department', 'Harris', [
               charge('Criminal Mischief >= $100 < $750', 'Penal Code § 28.03(b)(2)', 'class_b', '2021-09-17',
                      dismissed('2022-03-11', 'the arrest was based on false information provided by the complaining witness',
                                'other', 'The arrest was based on false information provided by the complaining witness, who has recanted.'),
                      '2398804', 'County Criminal Court at Law No. 7', '2021-09-29')], 'TEST-21-0917-332')],
           'Expunction eligible since 2022-03-11: dismissed because the arrest rested on false information (art. 55A.053).',
           _r('eligible', 'expunction', '2022-03-11', '55A.053')),
    client('whitfield-dana', 'Dana Whitfield', '1988-08-21', 'female', 'White', '99462038', '000-57-2946',
           '908 Live Oak Trace, Baytown, TX 77520', 'cases',
           [arrest('2020-11-14', 'Baytown Police Department', 'Harris', [
               charge('Theft of Property >= $100 < $750', 'Penal Code § 31.03(e)(2)(A)', 'class_b', '2020-11-14',
                      dismissed('2021-06-02', 'in the interest of justice'),
                      '2377120', 'County Criminal Court at Law No. 2', '2020-11-20'),
               charge('Criminal Trespass', 'Penal Code § 30.05', 'class_b', '2020-11-14',
                      dismissed('2021-06-02', 'in the interest of justice'),
                      '2377121', 'County Criminal Court at Law No. 2', '2020-11-20'),
           ], 'TEST-20-1114-507')],
           'Expunction eligible for both charges: dismissed in the interest of justice (not a 55A.053 reason), and misdemeanor limitations ran in 2023 (art. 55A.054).',
           _r('eligible', 'expunction', '2023-05-28', '55A.054')),
    client('pryor-jamal', 'Jamal Pryor', '1996-11-30', 'male', 'Black', '99618340', '000-48-7315',
           '1733 Riverstone Loop, Sugar Land, TX 77478', 'cases',
           [arrest('2018-06-09', 'Sugar Land Police Department', 'Fort Bend', [
               charge('Burglary of a Habitation', 'Penal Code § 30.02(c)(2)', 'felony_2', '2018-06-09',
                      acquitted('2019-04-22'), '18-DCR-0457', '400th District Court', '2018-06-20')])],
           'Expunction eligible since 2019-04-22: acquitted (art. 55A.002).',
           _r('eligible', 'expunction', '2019-04-22', '55A.002')),
    client('castillo-rhea', 'Rhea Castillo', '1991-07-19', 'female', 'Hispanic', '99157264', '000-62-4093',
           '1124 Gulf Breeze Court, Angleton, TX 77515', 'cases',
           [arrest('2020-01-30', 'Angleton Police Department', 'Brazoria', [
               charge('Theft of Property >= $100 < $750', 'Penal Code § 31.03(e)(2)(A)', 'class_b', '2020-01-30',
                      deferred('Guilty', '2020-07-14', '9 months', '2021-04-14',
                               'An order of nondisclosure under Section 411.072, Government Code, is not issued with this order.'),
                      '20-04417', 'County Court at Law No. 2', '2020-02-11')])],
           "Nondisclosure eligible since 2021-04-14 (Gov't Code § 411.072): nonviolent misdemeanor on deferred adjudication, discharged after more than 180 days, and no order was issued at discharge. Expunction not eligible.",
           _r('eligible', 'nondisclosure', '2021-04-14', '411.072')),
    client('brennan-skyler', 'Skyler Brennan', '2000-03-30', 'male', 'White', '99384510', '000-79-5264',
           '1520 Mesquite Hollow, Conroe, TX 77301', 'cases',
           [arrest('2025-06-30', "Montgomery County Sheriff's Office", 'Montgomery', [
               charge('Possession of Marijuana 2-4 oz', 'Health and Safety Code § 481.121(b)(2)', 'class_a', '2025-06-30',
                      declined('2025-10-02'), officer='POSS MARIJUANA >2OZ<=4OZ')], 'TEST-25-0630-913')],
           'Expunction eligible since 2026-06-30: no charge filed for a Class A misdemeanor, one year after the arrest (art. 55A.052(a)(2)).',
           _r('eligible', 'expunction', '2026-06-30', '55A.052')),
    client('bell-marcus', 'Marcus Bell', '1990-09-14', 'male', 'Black', '99510283', '000-44-6192',
           '1917 Post Oak Bend, Conroe, TX 77302', 'inbox',
           [arrest('2015-11-03', 'Conroe Police Department', 'Montgomery', [
               charge('Assault Causes Bodily Injury', 'Penal Code § 22.01(a)(1)', 'class_a', '2015-11-03',
                      acquitted('2016-05-10'), '15-08841', 'County Court at Law No. 3', '2015-11-20',
                      officer='ASSAULT CAUSES BODILY INJURY')], 'TEST-15-1103-114')],
           'Expunction eligible since 2016-05-10: acquitted at trial (art. 55A.002).',
           _r('eligible', 'expunction', '2016-05-10', '55A.002')),
    client('mensah-kofi', 'Kofi Mensah', '1994-02-27', 'male', 'Black', '99471358', '000-38-5270',
           '6309 Copper Kettle Lane, Houston, TX 77021', 'inbox',
           [arrest('2023-04-02', 'Houston Police Department', 'Harris', [
               charge('Assault - Bodily Injury', 'Penal Code § 22.01(a)(1)', 'class_a', '2023-04-02',
                      deferred('Guilty', '2023-07-06', '18 months', '2025-01-06',
                               'No affirmative finding of family violence (Art. 42A.504(b)).'),
                      '2412207', 'County Criminal Court at Law No. 11', officer='ASSAULT - BODILY INJURY')],
               'TEST-23-0402-207')],
           "Nondisclosure waiting until 2027-01-06: deferred adjudication for a listed-chapter misdemeanor, two years after the discharge on 2025-01-06 (Gov't Code § 411.0725). Expunction not eligible.",
           _r('waiting', 'nondisclosure', '2027-01-06', '411.0725')),
    client('duarte-rosa', 'Rosa Duarte', '2001-12-03', 'female', 'Hispanic', '99127604', '000-55-8031',
           '2819 Saltgrass Way, Pasadena, TX 77502', 'inbox',
           [arrest('2026-07-25', 'Pasadena Police Department', 'Harris', [
               charge('Theft of Property under $100', 'Penal Code § 31.03(e)(1)', 'class_c', '2026-07-25',
                      declined('2026-08-14', 'city'), officer='THEFT PROPERTY < $100')], 'TEST-26-0725-019')],
           'Expunction waiting until 2027-01-21: no charge filed for a Class C offense, 180 days after the arrest on 2026-07-25 (art. 55A.052(a)(1)).',
           _r('waiting', 'expunction', '2027-01-21', '55A.052')),
    client('cole-ethan', 'Ethan Cole', '1998-06-30', 'male', 'White', '99308274', '000-61-2495',
           '1502 Live Oak Trace, Houston, TX 77008', 'inbox',
           [arrest('2024-02-02', "Harris County Sheriff's Office", 'Harris', [
               charge('Theft $750-$2,500', 'Penal Code § 31.03(e)(3)', 'class_a', '2024-02-02',
                      dismissed('2025-11-03', 'the Defendant successfully completed a pretrial intervention program authorized under Section 76.011, Government Code'),
                      '2455901', 'County Criminal Court at Law No. 4', '2024-02-20', officer='THEFT $750-$2,500')],
               'TEST-24-0202-088')],
           'Expunction eligible since 2025-11-03: dismissed after completing a pretrial intervention program (art. 55A.053).',
           _r('eligible', 'expunction', '2025-11-03', '55A.053')),
    client('holloway-grace', 'Grace Holloway', '1987-01-19', 'female', 'White', '99684510', '000-29-4673',
           '1207 Cedar Post Drive, Angleton, TX 77515', 'inbox',
           [arrest('2014-08-08', 'Angleton Police Department', 'Brazoria', [
               charge('Forgery of a Government Record', 'Penal Code § 32.21(e)', 'state_jail', '2014-08-08',
                      convicted('2015-03-02', 'Guilty', '1 year, State Jail Division, Texas Department of Criminal Justice'),
                      '14-CR-1187', '239th District Court', officer='FORGERY GOVT RECORD')])],
           'Not eligible for either remedy: a felony conviction bars expunction and nondisclosure.',
           _r('not_eligible', 'expunction', None, '55A.051')),
    client('ortega-luis', 'Luis Ortega', '1992-10-11', 'male', 'Hispanic', '99250943', '000-84-7361',
           '3308 Bayou Vista Drive, Texas City, TX 77590', 'inbox',
           [arrest('2019-10-05', 'Galveston Police Department', 'Galveston', [
               charge('Driving While Intoxicated', 'Penal Code § 49.04', 'class_b', '2019-10-05',
                      deferred('Nolo Contendere', '2020-01-10', '12 months', '2021-01-11',
                               'Alcohol concentration at the time of the offense: 0.11. Ignition interlock: not required.'),
                      'MD-0091-2020', 'County Court at Law No. 1')]),
            arrest('2023-08-19', 'Texas City Police Department', 'Galveston', [
                charge('Possession of a Controlled Substance, Penalty Group 1, less than 1 gram',
                       'Health and Safety Code § 481.115(b)', 'state_jail', '2023-08-19',
                       dismissed('2024-03-01', 'insufficient evidence; the laboratory was unable to confirm the substance',
                                 'evidence', 'the laboratory was unable to confirm the substance'),
                       '23-CR-2210', '56th District Court', '2023-09-12', officer='POSS CS PG 1 < 1G')])],
           "Arrest 1 (DWI): nondisclosure eligible since 2023-01-11, two years after the discharge (Gov't Code § 411.0726). Arrest 2 (possession): expunction under the limitations route needs review (art. 55A.054).",
           _r('eligible', 'nondisclosure', '2023-01-11', '411.0726')),
]


def all_clients():
    return OLDER[:9] + [_from_firm(c) for c in FIRM_CLIENTS] + OLDER[9:]
