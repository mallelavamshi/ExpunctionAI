"""Papers no public blank exists for, set in the real layout and wording of their kind: the information
(art. 21.21), complaint (art. 21.22) and indictment, a DA's decline letter, the DPS Computerized Criminal
History printout and an Odyssey-style case summary."""
import pymupdf as fitz

from case_common import fact, last_first, long_date, mdy, plus, short_statute, d, MONTHS
from case_court import court_lines, filing_mark, finish_typed
from case_data import (DPS_LEVEL, FELONY, LEVEL_LABEL, agency_ori, court_ori, person, prosecutor_office,
                       prosecutor_ori, COUNTY_SEAT)
from case_paper import fit, para, sign_pdf, txt

W, H = 612, 792

ELEMENTS = [
    ('ASSAULT', "intentionally, knowingly and recklessly cause bodily injury to the complainant by striking the complainant with the Defendant's hand"),
    ('CARRY', 'intentionally, knowingly and recklessly carry on and about his person a handgun, while not on premises owned or controlled by the Defendant'),
    ('THEFT', 'unlawfully appropriate, by acquiring and otherwise exercising control over, property owned by the complainant, without the effective consent of the complainant and with the intent to deprive the complainant of the property, the value of the property being as stated above'),
    ('DWI', 'operate a motor vehicle in a public place while intoxicated, namely, not having the normal use of mental and physical faculties by reason of the introduction of alcohol into the body'),
    ('DRIVING', 'operate a motor vehicle in a public place while intoxicated, namely, not having the normal use of mental and physical faculties by reason of the introduction of alcohol into the body'),
    ('MISCHIEF', 'intentionally and knowingly damage and destroy tangible property owned by the complainant, without the effective consent of the complainant, causing a pecuniary loss in the amount stated above'),
    ('BURGLARY OF A HABITATION', 'with intent to commit theft, enter a habitation without the effective consent of the owner'),
    ('BURGLARY', 'with intent to commit theft, enter a building not then open to the public, without the effective consent of the owner'),
    ('CONTROLLED', 'intentionally and knowingly possess a controlled substance in Penalty Group 1, namely, cocaine, in an amount of less than one gram by aggregate weight, including adulterants and dilutants'),
    ('TRESPASS', 'enter and remain on the property of another without effective consent, having had notice that entry was forbidden'),
    ('MARIJUANA', 'intentionally and knowingly possess a usable quantity of marihuana in the amount stated above'),
    ('PROTECTIVE', 'in violation of a protective order issued under Chapter 85, Family Code, knowingly and intentionally go to and near the residence of the protected person described in the order'),
    ('CHILD', 'intentionally and knowingly cause bodily injury to a child fourteen years of age or younger'),
    ('FORGERY', 'with intent to defraud and harm another, make and pass a writing purporting to be a governmental record'),
]


def elements(offense):
    up = offense.upper()
    for k, v in ELEMENTS:
        if k in up:
            return v
    return 'commit the offense of %s' % offense


def caption(page, y, cause, court, county, name):
    t = 'CAUSE NO. %s' % cause
    txt(page, (W - fitz.get_text_length(t, fontname='tibo', fontsize=12)) / 2, y, t, 12, 'tibo')
    y += 26
    if 'District Court' in court:
        right = ['IN THE %s' % court.upper().replace(' COURT', ''), 'COURT OF']
    else:
        a, b = court_lines(court)
        right = ['IN THE %s' % a, '%s OF' % b]
    rows = [('THE STATE OF TEXAS', right[0]), ('', right[1]), ('V.', ''), ('', '%s COUNTY, TEXAS' % county.upper()),
            (name.upper(), '')]
    for left, r in rows:
        txt(page, 72, y, left, 12, 'tiro')
        txt(page, 300, y, '§', 12, 'tiro')
        fit(page, 324, y, r, 230, 12, 'tiro')
        y += 15
    return y + 10


def center(page, y, s, size=12, font='tibo'):
    txt(page, (W - fitz.get_text_length(s, fontname=font, fontsize=size)) / 2, y, s, size, font)


def charge_block(page, y, case, k, ch):
    """The charge box Texas prosecutors print above the instrument: offense, statute, level, dates, SID, TRN."""
    a = case.c['arrests'][k]
    page.draw_rect(fitz.Rect(66, y - 11, W - 66, y + 30), color=(0, 0, 0), width=0.6)
    txt(page, 72, y, 'Charge: %s' % ch['offense'].upper(), 9, 'hebo')
    txt(page, 72, y + 12, 'Statute: %s     Level: %s     Date of offense: %s' % (
        ch['statute'], LEVEL_LABEL[ch['level']], mdy(ch['offense_date'])), 8.5, 'helv')
    txt(page, 72, y + 24, 'SID: %s     TRN: %s     Arresting agency: %s' % (case.sid, case.trn(k), a['agency']), 8.5, 'helv')
    return y + 50


def charging(case, k, ch, kind):
    """kind: information, complaint or indictment."""
    c = case.c
    a = c['arrests'][k]
    county = a['county']
    office, title = prosecutor_office(county, ch['level'])
    ada = person('prosecutor', county, ch['cause'])
    doc = fitz.open()
    p = doc.new_page(width=W, height=H)
    y = caption(p, 92, ch['cause'], ch['court'], county, c['name'])
    y = charge_block(p, y, case, k, ch)
    center(p, y, kind.upper(), 14)
    y += 24
    txt(p, 72, y, 'IN THE NAME AND BY AUTHORITY OF THE STATE OF TEXAS:', 11, 'tibo')
    y += 20
    when = long_date(ch['offense_date']).upper()
    who = c['name'].upper()
    if kind == 'information':
        body = ('The undersigned Assistant %s of %s County, Texas, presents in and to the %s of %s County, Texas, '
                'that in %s County, Texas, %s, hereafter styled the Defendant, heretofore on or about %s, did then '
                'and there %s.' % (title, county, ch['court'], county, county, who, when, elements(ch['offense'])))
        tail = 'This information is based on the complaint of the affiant filed in this cause.'
    elif kind == 'complaint':
        body = ('Before me, the undersigned Assistant %s of %s County, Texas, this day appeared the undersigned '
                'affiant, who under oath says that he has good reason to believe and does believe that in %s County, '
                'Texas, %s, hereafter styled the Defendant, heretofore on or about %s, did then and there %s.'
                % (title, county, county, who, when, elements(ch['offense'])))
        tail = ''
    else:
        x = d(ch['filing_date'])
        term = 'January' if x.month <= 6 else 'July'
        body = ('THE GRAND JURY, for the County of %s, State of Texas, duly selected, impaneled, sworn, charged, and '
                'organized as such at the %s Term, A.D. %d, of the %s for said County, upon their oaths present in and '
                'to said Court at said term that %s, hereinafter styled Defendant, on or about %s, in %s County, Texas, '
                'did then and there %s.' % (county, term, x.year, ch['court'], who, when, county, elements(ch['offense'])))
        tail = ''
    y = para(p, 72, y, body, 468, 11.5, 'tiro', 16) + 6
    if tail:
        y = para(p, 72, y, tail, 468, 11.5, 'tiro', 16) + 6
    txt(p, 72, y, 'AGAINST THE PEACE AND DIGNITY OF THE STATE.', 11.5, 'tibo')
    y += 46
    r = case.rnd(kind, ch['cause'])
    if kind == 'complaint':
        officer = person('officer', a['agency'], case.id, k)
        sign_pdf(p, 80, y, officer, case.id + 'aff' + ch['cause'], height=22, max_w=170)
        p.draw_line((72, y + 2), (270, y + 2), width=0.6)
        txt(p, 72, y + 14, 'AFFIANT: %s, %s' % (officer, a['agency']), 9, 'tiro')
        txt(p, 72, y + 40, 'Sworn to and subscribed before me on %s.' % long_date(ch['filing_date']), 10.5, 'tiro')
        y += 80
    if kind == 'indictment':
        foreman = person('foreman', county, ch['cause'])
        txt(p, 72, y - 18, 'A TRUE BILL', 11, 'tibo')
        sign_pdf(p, 80, y + 2, foreman, case.id + 'fore' + ch['cause'], height=22, max_w=170)
        p.draw_line((72, y + 4), (270, y + 4), width=0.6)
        txt(p, 72, y + 16, 'FOREPERSON OF THE GRAND JURY', 9, 'tiro')
    sign_pdf(p, 336, y + 2, ada, case.id + 'ada' + kind + ch['cause'], height=22, max_w=170)
    p.draw_line((330, y + 4), (540, y + 4), width=0.6)
    txt(p, 330, y + 16, ada, 10, 'tiro')
    txt(p, 330, y + 28, 'Assistant %s' % title, 10, 'tiro')
    txt(p, 330, y + 40, '%s County, Texas' % county, 10, 'tiro')
    txt(p, 330, y + 52, 'State Bar No. 24%06d' % r.randint(0, 999999), 10, 'tiro')
    file = case.fname(kind)
    filing_mark(case, doc, file, ch['filing_date'], county, ch['court'], (0, 410, 600))
    finish_typed(case, doc, file, kind.title(), kind)
    case.add(file, 1, 'charging_instrument', kind.title(), [
        fact('person_name', c['name']), fact('cause_number', ch['cause']), fact('court', ch['court']),
        fact('county', county), fact('offense', ch['offense']), fact('statute', ch['statute']),
        fact('offense_level', ch['level']), fact('offense_date', ch['offense_date']),
        fact('filing_date', ch['filing_date']), fact('sid', case.sid), fact('trn', case.trn(k))])


def decline_letter(case, k, ch):
    c = case.c
    a = c['arrests'][k]
    o = ch['outcome']
    county = a['county']
    city = o.get('office') == 'city'
    if city:
        town = a['agency'].replace(' Police Department', '')
        office, sub, title = 'OFFICE OF THE CITY ATTORNEY', 'City of %s - Municipal Prosecution Division' % town, 'Assistant City Attorney'
        head = 'NOTICE OF DECLINATION'
        body = ('After review of the arrest report submitted by the %s, this office declines to prosecute %s for the '
                'offense referred above. No complaint will be filed in municipal court based on this arrest.'
                % (a['agency'], c['name']))
    else:
        name, t = prosecutor_office(county, ch['level'])
        office, sub, title = 'OFFICE OF THE %s' % t.upper(), '%s County, Texas - Intake Division' % county, 'Assistant %s' % t
        head = 'NOTICE OF CHARGE REFUSAL'
        body = ('After review of the offense report submitted by the %s, this office has declined to file charges '
                'against %s for the offense referred above. No information will be filed based on this arrest.'
                % (a['agency'], c['name']))
    boss = person('elected', county, office)
    ada = person('intake', county, case.id)
    doc = fitz.open()
    p = doc.new_page(width=W, height=H)
    center(p, 66, office, 14)
    center(p, 82, sub, 10.5, 'tiro')
    who = ('%s, City Attorney  -  %s, Texas' % (boss, town) if city
           else '%s, %s  -  %s, Texas' % (boss, t, COUNTY_SEAT[county]))
    center(p, 96, who, 9, 'tiro')
    p.draw_line((72, 104), (W - 72, 104), width=1.2)
    y = 140
    txt(p, 72, y, long_date(o['date']), 11.5, 'tiro')
    y += 34
    for s in ['Re:  State of Texas v. %s' % c['name'], '        Arrest date: %s' % long_date(a['date']),
              '        Arresting agency: %s' % a['agency'],
              '        Offense referred: %s (%s)' % (ch['offense'], LEVEL_LABEL[ch['level']]),
              '        Agency report no.: %s-%06d' % (a['date'][:4], case.rnd('rpt', k).randint(0, 999999))]:
        txt(p, 72, y, s, 11.5, 'tiro')
        y += 16
    y += 18
    center(p, y, head, 12.5)
    y += 28
    y = para(p, 72, y, body, 468, 11.5, 'tiro', 16) + 8
    y = para(p, 72, y, 'This decision is based on the information available to this office at the time of review. '
             'Please direct any questions to the Intake Division.', 468, 11.5, 'tiro', 16) + 40
    sign_pdf(p, 336, y, ada, case.id + 'decline', height=24, max_w=170)
    p.draw_line((330, y + 2), (540, y + 2), width=0.6)
    txt(p, 330, y + 15, ada, 11, 'tiro')
    txt(p, 330, y + 28, title, 11, 'tiro')
    file = case.fname('da-decline-letter')
    finish_typed(case, doc, file, head.title(), 'decline')
    case.add(file, 1, 'charge_declined', head.title(), [
        fact('person_name', c['name']), fact('arrest_date', a['date']), fact('arresting_agency', a['agency']),
        fact('county', county), fact('offense', ch['offense']), fact('offense_level', ch['level']),
        fact('disposition', 'not_filed'), fact('disposition_date', o['date'])])


# ---------- DPS Computerized Criminal History ----------

DPS_DISP = {'acquitted': 'ACQUITTED/NOT GUILTY', 'dismissed': 'DISMISSED', 'convicted': 'CONVICTED',
            'deferred': 'DEFERRED ADJUDICATION', 'declined': 'REJECTED/DECLINED BY PROSECUTOR'}


class Printout:
    def __init__(self, case):
        self.doc = fitz.open()
        self.case = case
        self.n = 0
        self.page = None
        self.new()

    def new(self):
        self.page = self.doc.new_page(width=W, height=H)
        self.n += 1
        self.y = 46
        self.line('TEXAS DEPARTMENT OF PUBLIC SAFETY - CRIME RECORDS SERVICE', bold=True)
        self.line('COMPUTERIZED CRIMINAL HISTORY (CCH) - FOR CRIMINAL JUSTICE PURPOSES ONLY    PAGE %d' % self.n)
        if self.n > 1:
            self.line('(CONTINUED)  SID: %s' % self.case.sid)
        self.rule()

    def line(self, s, bold=False, size=8.5):
        if self.y > H - 50:
            self.new()
        txt(self.page, 46, self.y, s, size, 'cobo' if bold else 'cour')
        self.y += size * 1.45

    def rule(self):
        self.page.draw_line((46, self.y - 6), (W - 46, self.y - 6), width=0.5)
        self.y += 4


def dps_history(case, break_before_court=False):
    c = case.c
    r = case.rnd('dps')
    pr = Printout(case)
    req = c['arrests'][0]['date']
    pr.line('REQ: CCH/QH  ORI: TX%s  PUR: C  ATN: %s  DATE: %s' % ('2270000', person('records', case.id).upper()[:14],
                                                                   mdy(plus(req, 400 + r.randint(0, 900)))))
    pr.rule()
    pr.line('IDENTIFICATION', bold=True)
    pr.line('SID: %s     FBI: %s' % (case.sid, '%07dAB%d' % (r.randint(0, 9999999), r.randint(1, 9))))
    pr.line('NAME: %s' % last_first(c['name']).replace(', ', ','))
    pr.line('ALIAS NAMES: %s' % ('; '.join(x.strip().upper() for x in case.aliases.split(',')) if case.aliases else 'NONE ON FILE'))
    pr.line('DOB: %s   SEX: %s   RACE: %s   POB: TX   DL: %s TX' % (mdy(c['dob']), c['sex'][0].upper(),
                                                                       {'Hispanic': 'H'}.get(c['race'], c['race'][0]), c['dl']))
    pr.rule()
    facts = [fact('person_name', c['name']), fact('date_of_birth', c['dob']), fact('sid', case.sid)]
    if case.aliases:
        facts.append(fact('aliases', case.aliases))
    g = 0
    for k, a in enumerate(c['arrests']):
        for ch in a['charges']:
            g += 1
            o = ch['outcome']
            pr.line('ARREST/CHARGE/DISPOSITION CYCLE %03d     TRN: %s' % (g, case.trn(k)), bold=True)
            pr.line('ARREST DATE: %s   AGENCY: %s %s' % (mdy(a['date']), agency_ori(a['agency'], a['county']), a['agency'].upper()))
            pr.line('  TRS: A001  OFFENSE: %s' % ch['officer'])
            pr.line('  CITATION: %s   LEVEL/DEGREE: %s   DOO: %s' % (short_statute(ch['statute']).upper(), DPS_LEVEL[ch['level']], mdy(ch['offense_date'])))
            cyc = [fact('trn', case.trn(k), g), fact('arrest_date', a['date'], g), fact('arresting_agency', a['agency'], g),
                   fact('offense', ch['officer'], g), fact('statute', short_statute(ch['statute']), g),
                   fact('offense_level', ch['level'], g), fact('offense_date', ch['offense_date'], g)]
            if o['kind'] == 'declined':
                pr.line('  PROSECUTION: ORI %s  ACTION: %s  DATE: %s' % (prosecutor_ori(a['county']), DPS_DISP['declined'], mdy(o['date'])))
                cyc += [fact('disposition', 'not_filed', g), fact('disposition_date', o['date'], g)]
            elif ch['filing_date'] or ch['cause']:
                if ch['filing_date']:
                    pr.line('  PROSECUTION: ORI %s  ACTION: FILED  DATE: %s' % (prosecutor_ori(a['county']), mdy(ch['filing_date'])))
                if break_before_court:
                    pr.new()
                    pr.line('CYCLE %03d (CONTINUED)' % g, bold=True)
                pr.line('  COURT: ORI %s  %s  CAUSE: %s' % (court_ori(a['county'], ch['court']), ch['court'].upper(), ch['cause']))
                cyc += [fact('cause_number', ch['cause'], g), fact('court', ch['court'], g)]
                when = {'acquitted': o.get('date'), 'dismissed': o.get('date'), 'convicted': o.get('date'),
                        'deferred': o.get('plea_date')}.get(o['kind'])
                if when:
                    pr.line('  DISPOSITION: %s   DATE: %s' % (DPS_DISP[o['kind']], mdy(when)))
                    code = {'acquitted': 'acquitted', 'dismissed': 'dismissed', 'convicted': 'convicted',
                            'deferred': 'deferred_adjudication'}[o['kind']]
                    cyc += [fact('disposition', code, g), fact('disposition_date', when, g)]
                    if o['kind'] == 'deferred':
                        pr.line('  COMMUNITY SUPERVISION: %s' % o['period'].upper())
                    if o['kind'] == 'convicted':
                        pr.line('  SENTENCE: %s' % o['sentence'].upper()[:70])
            pr.y += 6
            facts += cyc
    pr.line('*** END OF RECORD ***', bold=True)
    pr.y += 6
    for s in ['THIS RECORD IS BASED ON FINGERPRINT SUBMISSIONS AND COURT REPORTS RECEIVED BY THE DEPARTMENT.',
              'A DISPOSITION NOT SHOWN MAY NOT HAVE BEEN REPORTED. VERIFY WITH THE COURT OF RECORD.']:
        pr.line(s, size=7.5)
    file = case.fname('dps-history')
    n = pr.doc.page_count
    finish_typed(case, pr.doc, file, 'Computerized Criminal History', 'dps')
    case.add(file, n, 'dps_criminal_history', 'Computerized Criminal History', facts)


# ---------- Odyssey-style case summary ----------

FINAL = {'acquitted': ('Not Guilty - Acquitted', 'acquitted', 'date'), 'dismissed': ('Dismissed', 'dismissed', 'date'),
         'convicted': ('Convicted', 'convicted', 'date'), 'deferred': ('Discharged - Dismissed (Deferred Adjudication Completed)', 'discharged', 'discharge_date')}


def case_summary(case, k, ch):
    c = case.c
    a = c['arrests'][k]
    o = ch['outcome']
    county = a['county']
    doc = fitz.open()
    p = doc.new_page(width=W, height=H)
    y = 46
    txt(p, 46, y, '%s COUNTY - CRIMINAL CASE RECORDS' % county.upper(), 9, 'hebo')
    y += 22
    txt(p, 46, y, 'REGISTER OF ACTIONS', 15, 'hebo')
    txt(p, 380, y, 'CASE NO. %s' % ch['cause'], 12, 'hebo')
    y += 18
    p.draw_line((46, y - 8), (W - 46, y - 8), width=1)
    rows = [('State of Texas vs. %s' % c['name'], '§  Location: %s' % ch['court']),
            ('', '§  Judicial Officer: %s' % person('judge', ch['court'], county)),
            ('', '§  Filed on: %s' % mdy(ch['filing_date'] or o.get('plea_date') or o.get('date'))),
            ('Case Type: %s' % ('Felony' if ch['level'] in FELONY else 'Misdemeanor'), '§')]
    for left, right in rows:
        txt(p, 46, y, left, 9.5, 'helv')
        txt(p, 300, y, right, 9.5, 'helv')
        y += 13
    y += 10

    def head(s):
        nonlocal y
        p.draw_rect(fitz.Rect(46, y - 10, W - 46, y + 4), color=None, fill=(0.86, 0.86, 0.86))
        txt(p, 50, y, s, 9.5, 'hebo')
        y += 18

    head('PARTY INFORMATION')
    txt(p, 50, y, 'Defendant   %s     DOB: %s     SID: %s' % (last_first(c['name']), mdy(c['dob']), case.sid), 9, 'helv')
    y += 20
    head('CHARGE INFORMATION')
    txt(p, 50, y, 'Charges: %s' % c['name'], 9, 'helv')
    txt(p, 300, y, 'Statute', 9, 'hebo')
    txt(p, 420, y, 'Level', 9, 'hebo')
    txt(p, 510, y, 'Date', 9, 'hebo')
    y += 13
    fit(p, 50, y, '1. %s' % ch['offense'].upper(), 245, 9, 'helv')
    txt(p, 300, y, short_statute(ch['statute']), 9, 'helv')
    txt(p, 420, y, LEVEL_LABEL[ch['level']].replace(' Misdemeanor', ' Misd.'), 9, 'helv')
    txt(p, 510, y, mdy(ch['offense_date']), 9, 'helv')
    y += 22
    head('EVENTS & ORDERS OF THE COURT')
    r = case.rnd('summary', ch['cause'])
    events = []
    if ch['filing_date']:
        events += [(ch['filing_date'], 'Charging Instrument Filed (%s)' % ('Indictment' if ch['level'] in FELONY else 'Information'))]
        events += [(plus(ch['filing_date'], 1), 'Bond Set / Posted')]
        start = ch['filing_date']
    else:
        start = plus(a['date'], 10)
    for i in range(r.randint(2, 4)):
        start = plus(start, r.randint(20, 45))
        events.append((start, r.choice(['Arraignment (Reset)', 'Docket Call - Reset', 'Pretrial Hearing (Reset)', 'Status Conference'])))
    if o['kind'] == 'deferred':
        events += [(o['plea_date'], 'Plea - %s; Deferred Adjudication, %s' % (o['plea'], o['period'])),
                   (o['discharge_date'], 'Order of Discharge Signed')]
    if o['kind'] == 'acquitted':
        events += [(o['date'], 'Jury Trial - Verdict: Not Guilty')]
    if o['kind'] == 'dismissed':
        events += [(o['date'], "State's Motion to Dismiss - Granted")]
    if o['kind'] == 'convicted':
        events += [(o['date'], 'Plea - %s; Judgment and Sentence' % o['plea'])]
    for when, what in sorted(events):
        txt(p, 50, y, mdy(when), 9, 'helv')
        fit(p, 130, y, what, 420, 9, 'helv')
        y += 13
    y += 10
    label, code, key = FINAL[o['kind']]
    head('DISPOSITIONS')
    txt(p, 50, y, mdy(o[key]), 9, 'hebo')
    txt(p, 130, y, 'Disposition (Judicial Officer: %s)' % person('judge', ch['court'], county), 9, 'helv')
    y += 13
    fit(p, 140, y, '1. %s  -  %s' % (ch['offense'].upper(), label), 410, 9, 'helv')
    y += 13
    if o['kind'] == 'convicted':
        fit(p, 140, y, 'Sentence: %s' % o['sentence'], 410, 9, 'helv')
        y += 13
    txt(p, 46, H - 40, 'Printed %s - this record is not a certified copy.' % mdy(plus(o[key], 300 + r.randint(0, 400))), 7.5, 'helv')
    file = case.fname('case-summary')
    finish_typed(case, doc, file, 'Register of Actions', 'summary')
    facts = [fact('person_name', c['name']), fact('cause_number', ch['cause']), fact('court', ch['court']),
             fact('county', county), fact('date_of_birth', c['dob']), fact('sid', case.sid),
             fact('offense', ch['offense']), fact('statute', short_statute(ch['statute'])),
             fact('offense_level', ch['level']), fact('offense_date', ch['offense_date'])]
    if ch['filing_date']:
        facts.append(fact('filing_date', ch['filing_date']))
    if o['kind'] == 'deferred':
        facts += [fact('plea', o['plea']), fact('plea_date', o['plea_date']), fact('supervision_period', o['period'])]
    if o['kind'] == 'convicted':
        facts += [fact('plea', o['plea']), fact('sentence', o['sentence'])]
    facts += [fact('disposition', code), fact('disposition_date', o[key])]
    case.add(file, 1, 'docket_sheet', 'Register of Actions', facts)
