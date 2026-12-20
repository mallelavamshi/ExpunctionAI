"""Papers filled by hand at arrest and jail intake, then scanned: the DPS CR-43, the jail's screening form
and the magistrate's warning. Each builder adds the paper and the facts it states to the Case."""
import pymupdf as fitz
from PIL import ImageDraw

from case_common import fact, last_first, mdy, ordinal, plus, short_statute, MONTHS, d
from case_data import (CR43_LEVEL, COUNTY_SEAT, FELONY, agency_ori, offense_code, person)
from case_paper import S, image_pdf, mark_image, photo, raster, rewrite_lines, scan

FONTS = 'C:/Windows/Fonts/'


def _scan_pages(case, key, imgs, kind, ocr=None):
    """Scan each image the way this client's papers were scanned; turn a page if the plan says so."""
    r = case.rnd('scan', key)
    pages = []
    for i, img in enumerate(imgs):
        rot = case.plan['rot'].get(kind, 0) if i == 0 else 0
        fax = None
        if kind in case.plan['fax']:
            fax = '%s  FROM: %s  P.%03d' % (mdy(case.plan['fax'][kind]), case.plan['fax_from'], i + 1)
        data, land = scan(img, case.id + key + str(i), color=r.random() < 0.5, skew=r.uniform(-1.3, 1.3),
                          light=r.choice([0, 0, 0.15, 0.3]), light_angle=r.choice([0, 90, 180, 270]),
                          contrast=r.uniform(0.84, 1.0), brightness=r.uniform(0.98, 1.04), blur=r.uniform(0.3, 0.6),
                          noise=r.randint(600, 2000), streak=r.random() < 0.25, holes=r.random() < 0.2, fax=fax,
                          rot=rot, jpeg=r.randint(58, 70))
        pages.append((data, land, ocr if i == 0 else None))
    return pages


def _blank_page(path, page_no=0):
    doc = fitz.open(path)
    if doc.page_count > 1:
        doc.select([page_no])
    return doc, doc[0]


def _put(img, pen, r, value, mode=None, px=None, dx=3):
    """Write value inside widget rect r (points), on its bottom line."""
    h = px or min(r.height * S * 0.95, 12.5 * S)
    return pen.write(img, value, r.x0 * S + dx, r.y1 * S - 3, h, max_w=r.width * S - dx - 3, mode=mode)


def _ill(case, kind, field):
    ill = case.plan.get('illegible')
    return ill[2] if ill and ill[0] == kind and ill[1] == field else None


# ---------- DPS CR-43 ----------

def _date_style(case, k):
    style = case.rnd('datefmt', k).randint(0, 2)

    def f(iso):
        x = d(iso)
        return ['%02d/%02d/%04d' % (x.month, x.day, x.year), '%d-%d-%04d' % (x.month, x.day, x.year),
                '%04d%02d%02d' % (x.year, x.month, x.day)][style]
    return f


def _physical(case):
    r = case.rnd('phys')
    male = case.c['sex'] == 'male'
    return {'HGT': str(r.choice([5, 5, 6]) if male else 5) + '%02d' % r.randint(1, 11), 'WGT': str(r.randint(150, 230) if male else r.randint(115, 180)),
            'EYE': r.choice(['BRO', 'BRO', 'BLU', 'HAZ', 'GRN']), 'HAIR': r.choice(['BLK', 'BRO', 'BLN', 'RED']) if case.c['race'] == 'White' else 'BLK',
            'SMT': r.choice(['NONE', 'NONE', 'TAT R ARM', 'SC L HAND', 'TAT NECK'])}


RACE = {'White': ('W', 'N'), 'Black': ('B', 'N'), 'Asian': ('A', 'N'), 'Hispanic': ('H', 'H')}


def cr43(case, k, a, blank):
    c = case.c
    doc, page = _blank_page(blank)
    rects = {}
    for w in page.widgets():
        rects.setdefault(w.field_name, []).append(fitz.Rect(w.rect))
    for w in list(page.widgets()):
        page.delete_widget(w)
    base = raster(page)
    doc.close()
    officer = person('officer', a['agency'], case.id, k)
    pen = case.pen('officer', k)
    jail = case.pen('jailer', k)
    when = _date_style(case, k)
    phys = _physical(case)
    race, eth = RACE[c['race']]
    ori = agency_ori(a['agency'], a['county'])
    r = case.rnd('cr43', k)
    agn = '%s-%06d' % (a['date'][2:4], r.randint(1000, 999999))
    imgs, facts = [], []
    for gi, ch in enumerate(a['charges']):
        g = gi + 1
        img = base.copy()

        def put(name, value, mode=None, i=0, px=None):
            if value:
                _put(img, pen, rects[name][i], value, mode, px)

        name_mode = _ill(case, 'cr43', 'person_name') if gi == 0 else None
        put('TRN', case.trn(k))
        put('DATE OF ARREST DOA', when(a['date']))
        put('DPS NO SID', case.sid)
        put('CONTRIBUTOR ORI', ori)
        put('NAME LAST FIRST MIDDLE NAM', last_first(c['name']), name_mode)
        put('DATE OF BIRTH DOB', when(c['dob']))
        put('PLACE OF BIRTH POB', 'TX')
        put('SEX', c['sex'][0].upper())
        put('RACE', race)
        put('ETH', eth)
        put('HGT', phys['HGT'])
        put('WGT', phys['WGT'])
        put('EYE', phys['EYE'])
        put('HAIR', phys['HAIR'])
        put('SOCIAL SECURITY NO SOC', c['ssn'])
        put('SCARS MARKS TATTOOS AMPUTATIONS SMT', phys['SMT'])
        put('CITZ', 'US')
        put('DL #', c['dl'])
        put('STATE', 'TX')
        put('ALIAS NAMES AKA', case.aliases or '')
        put('ADDRESS CITY STATE ZIP', c['address'])
        put('CHARGING AGENCY ORI', ori)
        put('CHARGING AGENCY NAME', a['agency'])
        put('AGENCY ARREST NO AGN', agn)
        put('AGENCY CASE NO OCA', '%s-%07d' % (a['date'][:4], r.randint(100000, 9999999)))
        put('DMV-A', 'N')
        put('OFFENSE CODE AON', offense_code(ch['officer']))
        put('OFFENSE LITERAL AOL', ch['officer'])
        st_mode = _ill(case, 'cr43', 'statute') if gi == 0 else None
        put('STATUTE CITATION CIT', short_statute(ch['statute']), st_mode)
        put('FELONY-A' if ch['level'] in FELONY else 'MISDEMEANOR', CR43_LEVEL[ch['level']])
        doo_mode = _ill(case, 'cr43', 'offense_date') if gi == 0 else None
        put('DATE OF OFFENSE DOO', when(ch['offense_date']), doo_mode)
        badge = r.randint(1000, 9999)
        put('PREPARED BY PLEASE PRINT', 'OFC. %s #%d' % (officer.upper(), badge))
        put('DATE - ARREST PREPARED', when(a['date']))
        if a['booking']:
            _put(img, jail, rects['FOR LOCAL AGENCY USERow1'][1], 'BOOKING # %s' % a['booking'], px=11 * S)
        nr = rects['Supplement Required'][1]
        pen.tick(img, nr.x0 * S, nr.y0 * S, nr.width * S)
        if gi:  # the second charge on a supplemental copy
            ImageDraw.Draw(img).rectangle((88 * S, 242 * S, 117 * S, 258 * S), fill=(255, 255, 255, 255))
            pen.write(img, 'A%03d' % g, 90 * S, 257 * S, 14 * S)
        mark_image(img)
        imgs.append(img)

        add = lambda f, v, ill=None: facts.append(fact(f, v, g, bool(ill)))  # noqa: E731
        if gi == 0:
            add('person_name', c['name'], name_mode)
            for f, v in (('date_of_birth', c['dob']), ('sex', c['sex']), ('race', race), ('ssn', c['ssn']),
                         ('dl_number', c['dl']), ('address_at_arrest', c['address']), ('sid', case.sid),
                         ('trn', case.trn(k))):
                add(f, v)
            if case.aliases:
                add('aliases', case.aliases)
            add('arrest_date', a['date'])
            add('arresting_agency', a['agency'])
            if a['booking']:
                add('booking_number', a['booking'])
        add('offense', ch['officer'])
        add('statute', short_statute(ch['statute']), st_mode)
        add('offense_level', ch['level'])
        add('offense_date', ch['offense_date'], doo_mode)
    ocr = _garbled(case, a) if case.plan.get('ocr') and k == 0 else None
    file = case.fname('cr-43-arrest-report')
    image_pdf(case.path(file), _scan_pages(case, file, imgs, 'cr43', ocr), 'CR-43')
    case.add(file, len(imgs), 'booking_sheet', 'Criminal History Reporting Form', facts)


def _garbled(case, a):
    """A bad OCR layer: what a cheap OCR made of the handwriting."""
    swap = str.maketrans({'O': '0', 'I': '1', '1': 'l', '0': 'O', 'S': '5', 'B': '8', 'A': '4'})
    rows = ['TEXAS DEPARTMENT OF PUBLIC SAFETY CRIMINAL HISTORY REPORTING FORM',
            'TRN %s  DOA %s  SID %s' % (case.trn(0), mdy(a['date']), case.sid),
            'NAME %s  DOB %s' % (last_first(case.c['name']), mdy(case.c['dob'])),
            'CHARGING AGENCY %s' % a['agency'].upper()]
    rows += ['AOL %s' % ch['officer'] for ch in a['charges']]
    return '\n'.join(r.translate(swap) for r in rows) + "\n~~ ;;; ,,. ' ` |||"


# ---------- jail screening (TCJS) ----------

QUESTIONS = ['Is the inmate unable', '1a. Does', '1b. Are', '1c. Have', '1d. Are', '2. Do you hear', '3. Do you currently',
             '4. Prior to arrest', '5. Do you have', '6. Are you worried', '7. Are you extremely', '8. Have you ever',
             '9. Have you been', '10. If yes', '11. In school', '12. Have you lost', '13. Does inmate show',
             '14. Does inmate display', '15. Is the inmate', '16. Inmate has']
YES_NO = ['Serious injury', 'Currently taking', 'Any disability', 'Does inmate appear', 'traumatic brain injury']


def screening(case, k, a, blank):
    c = case.c
    doc, page = _blank_page(blank)
    find = lambda s: page.search_for(s)[0]  # noqa: E731
    spots = {s: find(s) for s in ['County:', 'Date and Time:', 'Name of Screening Officer:', 'Inmate', 'Gender:', 'DOB:',
                                  'Match here', 'Supervisor Signature, Date and Time:']}
    q = [find(s) for s in QUESTIONS]
    yn = []
    for s in YES_NO:
        line = find(s)
        row = fitz.Rect(20, line.y0 - 1, 600, line.y1 + 1)
        yes = page.search_for('Yes', clip=row)[0]
        no = page.search_for('No', clip=fitz.Rect(yes.x1, row.y0, 600, row.y1))[0]
        yn.append((s, yes, no))
    preg = fitz.Rect(360, spots['Gender:'].y0 - 1, 600, spots['Gender:'].y1 + 1)
    preg_no = page.search_for('No', clip=preg)[0]
    img = raster(page)
    doc.close()
    pen = case.pen('jailer', k + 10)
    r = case.rnd('screen', k)
    when = plus(a['date'], r.choice([0, 0, 1]))
    officer = person('jailer', a['county'], case.id, k)
    mode = _ill(case, 'screening', 'person_name')
    px = 11.5 * S

    def after(rect, value, w=120, m=None):
        return pen.write(img, value, rect.x1 * S + 5, rect.y1 * S - 4, px, max_w=w * S, mode=m)

    after(spots['County:'], a['county'].upper(), 100)
    after(spots['Date and Time:'], '%s %02d%02d' % (mdy(when), r.randint(0, 23), r.choice([5, 15, 20, 40, 55])), 86)
    after(spots['Name of Screening Officer:'], officer, 130)
    inmate = spots['Inmate']
    pen.write(img, last_first(c['name']), (inmate.x1 + 44) * S, inmate.y1 * S - 4, px, max_w=125 * S, mode=mode)
    after(spots['Gender:'], c['sex'][0].upper() if r.random() < 0.6 else c['sex'].upper(), 26)
    after(spots['DOB:'], mdy(c['dob']), 42)
    box = 7 * S
    if c['sex'] == 'female':
        pen.tick(img, (preg_no.x1 + 1.5) * S, (preg_no.y0 + 1.5) * S, box)
    dwi = any('Intoxicated' in ch['offense'] for ch in a['charges'])
    for s, yes, no in yn:
        if dwi and s == 'Does inmate appear':
            pen.tick(img, (yes.x1 + 1.5) * S, (yes.y0 + 1.5) * S, box)
            pen.write(img, 'ODOR OF ALC.', 432 * S, yes.y1 * S - 4, 10 * S, max_w=140 * S)
        else:
            pen.tick(img, (no.x1 + 1.5) * S, (no.y0 + 1.5) * S, box)
    for rect in q:
        pen.tick(img, 452 * S, (rect.y0 + 1.5) * S, box)
    ac = spots['Match here']
    pen.write(img, r.choice(['No CCQ match. Calm, cooperative.', 'CCQ - no match. Answered all questions.',
                             'Cooperative. No CCQ match.']), (ac.x1 + 8) * S, ac.y1 * S - 3, 11 * S, max_w=330 * S)
    sup = spots['Supervisor Signature, Date and Time:']
    sign = case.pen('sign', 20 + k)
    sign.sign(img, person('supervisor', a['county'], k), (sup.x1 + 10) * S, sup.y1 * S - 4, 13 * S, max_w=150 * S)
    pen.write(img, mdy(when), (sup.x1 + 190) * S, sup.y1 * S - 4, px, max_w=80 * S)
    mark_image(img)
    file = case.fname('jail-screening')
    image_pdf(case.path(file), _scan_pages(case, file, [img], 'screening'), 'Jail screening')
    case.add(file, 1, 'booking_sheet', 'Screening Form for Suicide and Medical/Mental/Developmental Impairments', [
        fact('county', a['county']), fact('person_name', c['name'], illegible=bool(mode)),
        fact('sex', c['sex']), fact('date_of_birth', c['dob'])])


# ---------- Art. 15.17 magistrate's warning (Matagorda County's layout, county swapped) ----------

def warning(case, k, a, blank):
    c = case.c
    county = a['county']
    seat = COUNTY_SEAT[county]
    doc, page = _blank_page(blank)
    rewrite_lines(page, [
        ('Date of Arrest', lambda t: t.replace('Matagorda', county)),
        ('COUNTY OF MATAGORDA', 'COUNTY OF %s ' % county.upper()),
        ('Before me, the undersigned', lambda t: t.replace('Matagorda', county)),
        ('Place of warning', 'Place of warning: %s County Sheriff\u2019s Office, %s, %s County, Texas ' % (county, seat, county)),
    ], fontfile=FONTS + 'ARIALN.TTF', bold_fontfile=FONTS + 'ARIALNB.TTF')
    find = lambda s, i=0: page.search_for(s)[i]  # noqa: E731
    lab = {s: find(s) for s in ['Law Enforcement Agency', 'Date of Arrest', 'Warrant #', 'Place of Arrest', 'Bail Set $',
                                'day of', 'appeared', 'You are charged with the offense of', 'a felony', 'a misdemeanor',
                                ', Defendant', 'Date signed:', 'Having found that conditions are NOT',
                                'necessary) by:', 'Witness/Officer', 'YES', 'clock',
                                'ARE YOU REQUESTING AN ATTORNEY']}
    lowest = lambda s: max(page.search_for(s), key=lambda r: r.y0)  # noqa: E731
    lab['Magistrate'] = lowest('Magistrate')  # the signature line's label, not the title or the text
    lab[', Defendant'] = lowest(', Defendant')
    court = page.search_for('Court', clip=fitz.Rect(250, lab['Law Enforcement Agency'].y0, 600, lab['Law Enforcement Agency'].y1))[0]
    time = page.search_for('Time', clip=fitz.Rect(150, lab['Date of Arrest'].y0, 600, lab['Date of Arrest'].y1))[0]
    on_the = page.search_for('on the', clip=fitz.Rect(36, lab['day of'].y0, 600, lab['day of'].y1))[0]
    of20 = page.search_for('of 20', clip=fitz.Rect(lab['day of'].x1, lab['day of'].y0, 600, lab['day of'].y1))[0]
    at = page.search_for('at', clip=fitz.Rect(of20.x1, lab['day of'].y0, 600, lab['day of'].y1))[0]
    ticks = [find(s) for s in ['You have the right to hire', 'You have the right to have an attorney present',
                               'You have the right to remain silent', 'You are not required to make',
                               'You have the right to stop', 'You have the right to have an examining',
                               'You have the right to request the appointment', 'A financial affidavit',
                               'An affidavit is a written', 'If defendant meets indigence', 'An application for a court',
                               'That reasonable assistance', 'That an attorney should attempt']]
    consular = find('Do you want us to notify')
    cons_no = page.search_for('NO', clip=fitz.Rect(consular.x1, consular.y0, 600, consular.y1))[0]
    req = lab['ARE YOU REQUESTING AN ATTORNEY']
    req_ans = page.search_for('YES', clip=fitz.Rect(req.x1, req.y0, 600, req.y1))[0]
    img = raster(page)
    doc.close()
    r = case.rnd('warn', k)
    officer = case.pen('officer', k)
    mag = case.pen('magistrate', k)
    when = plus(a['date'], r.choice([0, 1, 1]))
    px = 11 * S
    mode = _ill(case, 'warning', 'person_name')

    def after(rect, value, w, pen=officer, m=None, dx=4):
        return pen.write(img, value, (rect.x1 + dx) * S, rect.y1 * S - 3.5, px, max_w=w * S, mode=m)

    offense = ' / '.join(ch['officer'] for ch in a['charges'])
    felony = any(ch['level'] in FELONY for ch in a['charges'])
    after(lab['Law Enforcement Agency'], a['agency'], 200)
    after(lab['Date of Arrest'], mdy(a['date']), 120)
    after(time, '%02d:%02d' % (r.randint(0, 23), r.randint(0, 59)), 80)
    after(lab['Warrant #'], r.choice(['NONE', 'N/A', 'W/O WARRANT']), 120)
    after(lab['Place of Arrest'], c['address'].split(',')[1].strip().upper() if ',' in c['address'] else seat.upper(), 110)
    bail = {True: '5,000', False: r.choice(['500', '1,000', '1,500', '2,500'])}[felony]
    after(lab['Bail Set $'], bail, 120)
    after(court, '', 10)
    officer.tick(img, (lab['YES'].x0 - 11) * S, lab['YES'].y0 * S, 9 * S)
    x = d(when)
    after(on_the, ordinal(x.day), 40, mag)
    after(lab['day of'], MONTHS[x.month - 1], 90, mag)
    after(of20, str(x.year)[2:], 25, mag, dx=1)
    hour = r.randint(7, 11)
    after(at, '', 5, mag)
    mag.write(img, '%d:%02d' % (hour, r.choice([0, 15, 30, 45])), 46 * S, lab['clock'].y1 * S - 3.5, px, max_w=70 * S)
    mag.write(img, 'a', (lab['clock'].x1 + 22) * S, lab['clock'].y1 * S - 3.5, px)
    after(lab['appeared'], last_first(c['name']), 300, mag, mode)
    after(lab['You are charged with the offense of'], offense, 330, mag)
    box = 8.5 * S
    fm = lab['a felony' if felony else 'a misdemeanor']
    mag.tick(img, (fm.x0 - 10) * S, fm.y0 * S + 1, box)
    for t in ticks:
        mag.tick(img, 36 * S, t.y0 * S + 1, box)
    mag.tick(img, (cons_no.x0 - 10) * S, cons_no.y0 * S, box)
    mag.tick(img, (req_ans.x0 - 10) * S, req_ans.y0 * S, box)
    dsig = case.pen('sign', 30 + k)
    dfn = lab[', Defendant']
    dsig.sign(img, c['name'], 60 * S, dfn.y1 * S - 4, 15 * S, max_w=(dfn.x0 - 70) * S)
    after(lab['Date signed:'], mdy(when), 120, mag)
    nf = lab['Having found that conditions are NOT']
    mag.tick(img, 36 * S, nf.y0 * S + 1, box)
    msig = case.pen('sign', 40 + k)
    msig.sign(img, person('magistrate', county, case.id), 50 * S, (lab['Magistrate'].y0 - 3) * S, 16 * S, max_w=200 * S)
    osig = case.pen('sign', 50 + k)
    osig.sign(img, person('officer', a['agency'], case.id, k), 340 * S, (lab['Witness/Officer'].y0 - 3) * S, 15 * S, max_w=200 * S)
    after(lab['necessary) by:'], 'N/A', 100, mag)
    mark_image(img)
    facts = [fact('person_name', c['name'], illegible=bool(mode)), fact('arrest_date', a['date']),
             fact('arresting_agency', a['agency']), fact('offense', offense), fact('county', county)]
    if case.plan.get('photo'):
        file = case.fname('magistrates-warning', '.jpg')
        with open(case.path(file), 'wb') as fh:
            fh.write(photo(img, case.id + 'photo'))
    else:
        file = case.fname('magistrates-warning')
        image_pdf(case.path(file), _scan_pages(case, file, [img], 'warning'), "Magistrate's Warning")
    case.add(file, 1, 'booking_sheet', "Magistrate's Warning", facts)
