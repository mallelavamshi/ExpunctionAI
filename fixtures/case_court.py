"""Court papers on official blanks, typed and e-filed: the OCA judgment forms (acquittal, deferred adjudication,
conviction, discharge) and the county Motion to Dismiss and Order. Also the filing marks (e-file header or
rubber stamp) and the 'printed and scanned' path every typed paper can take."""
import pymupdf as fitz

from case_common import fact, last_first, long_date, mdy, ordinal, plus, short_statute, MONTHS, d
from case_data import (FELONY, LEVEL_LABEL, clerk, clerk_title, judge, person, prosecutor_office)
from case_paper import (BLACK, S, blank_out, efile_header, fit, image_pdf, mark_pdf, meta, para, raster, scan,
                        sign_pdf, stamp_pdf, txt)

FONTS = 'C:/Windows/Fonts/'
EFILE = {'Harris', 'Travis', 'Fort Bend', 'Dallas', 'Montgomery'}
VAL = 'tibo'  # typed values: Times bold, as a clerk's merge fills these forms


# ---------- filing marks and finishing ----------

def filing_mark(case, doc, file, filed, county, court, stamp_at):
    """E-filed papers carry the e-filing header; older papers and other counties a rubber stamp."""
    r = case.rnd('filed', file)
    hour = r.choice([8, 9, 9, 10, 11, 13, 14, 15, 16])
    minute = r.randint(0, 59)
    title = clerk_title(county, court)
    name = clerk(county, title)
    x = d(filed)
    if county in EFILE and filed >= '2016-06-01':
        ampm = '%d:%02d %s' % ((hour - 1) % 12 + 1, minute, 'AM' if hour < 12 else 'PM')
        stamp = '%d/%d/%d %s' % (x.month, x.day, x.year, ampm)
        efile_header(doc[0], ['Filed %s' % stamp, '%s - %s' % (name, title), '%s County, Texas' % county,
                              'Envelope No. %d' % r.randint(10000000, 99999999),
                              'By: %s' % person('deputy', county, file, case.id), 'Filed: %s' % stamp])
    else:
        page_no, sx, sy = stamp_at
        color = (0.70, 0.12, 0.14) if r.random() < 0.6 else (0.12, 0.12, 0.14)
        lines = ['FILED', '%s %02d %d' % (MONTHS[x.month - 1][:3].upper(), x.day, x.year),
                 "AT %d:%02d O'CLOCK %s.M." % ((hour - 1) % 12 + 1, minute, 'A' if hour < 12 else 'P'),
                 name.upper(), '%s, %s CO., TEXAS' % (title.upper(), county.upper()),
                 'BY __________ DEPUTY']
        stamp_pdf(doc[page_no], sx, sy, lines, color=color, angle=r.uniform(-6, 6), size=6.5)
        page = doc[page_no]
        # the deputy's initials over the stamp's line, by hand
        sign_pdf(page, sx + 30, sy + 62, person('deputy', county, file, case.id), case.id + file, height=10, max_w=40)


def finish_typed(case, doc, file, title, kind):
    """Mark every page; save as an e-filed PDF, or print and scan it if the plan says so."""
    for p in doc:
        mark_pdf(p)
    style = case.plan['scanned'].get(kind)
    if not style:
        meta(doc, title, 'eFileTexas (fictional)')
        doc.subset_fonts()
        doc.save(case.path(file), garbage=4, deflate=True, no_new_id=True)
        doc.close()
        return
    r = case.rnd('typedscan', file)
    pages = []
    for i, p in enumerate(doc):
        img = raster(p)
        fax = ('%s  FROM: %s  P.%03d' % (mdy(case.plan['fax'].get(kind, '2000-01-01')), case.plan['fax_from'], i + 1)
               if style == 'fax' else None)
        rot = case.plan['rot'].get(kind, 0) if i == 0 else 0
        data, land = scan(img, case.id + file + str(i), color=False, skew=r.uniform(-1.6, 1.6), light=r.choice([0, 0.2]),
                          light_angle=90, contrast=r.uniform(0.8, 0.95), blur=0.5, noise=r.randint(1200, 3000),
                          lowres=0.8 if style == 'fax' else 1.0, streak=r.random() < 0.4, holes=r.random() < 0.3,
                          fax=fax, rot=rot, jpeg=60)
        pages.append((data, land, None))
    doc.close()
    image_pdf(case.path(file), pages, title)


# ---------- helpers on the OCA blanks ----------

def at(page, label, i=0, clip=None):
    """Where a printed label is: matched word by word, case and all (small caps break search_for's boxes)."""
    want = label.split()
    words = page.get_text('words', clip=clip)
    hits = []
    for j in range(len(words) - len(want) + 1):
        seq = words[j:j + len(want)]
        if all(w[4] == t for w, t in zip(seq[:-1], want[:-1])) and seq[-1][4].startswith(want[-1]):
            r = fitz.Rect(seq[0][:4])
            for w in seq[1:]:
                r |= fitz.Rect(w[:4])
            last = seq[-1]
            if last[4] != want[-1]:  # the label ends inside a longer word, e.g. 'NO.:' or 'TX_'
                frac = len(want[-1]) / len(last[4])
                r.x1 = last[0] + (last[2] - last[0]) * frac
            hits.append(r)
    if not hits:
        hits = page.search_for(label, clip=clip)
    if not hits:
        raise KeyError(label)
    return hits[i]


def after(page, label, value, dx=4, max_w=180, size=10, i=0, below=False, x=None):
    r = at(page, label, i)
    if below:
        fit(page, x if x is not None else r.x0, r.y1 + 10.5, value, max_w, size, VAL)
    else:
        fit(page, x if x is not None else r.x1 + dx, r.y1 - 2.6, value, max_w, size, VAL)


def tick(page, label, i=0, dx=-8.5):
    """An X typed in the check box in front of a printed choice."""
    r = at(page, label, i)
    txt(page, r.x0 + dx, r.y1 - 2.2, 'X', 10, 'hebo')


def court_lines(court):
    up = court.upper()
    if ' AT LAW' in up:
        a, b = up.split(' AT LAW', 1)
        return a.strip(), 'AT LAW' + b
    i = up.rfind('COURT')
    return up[:i].strip(), up[i:]


def line_rect(page, pred):
    for b in page.get_text('dict')['blocks']:
        for ln in b.get('lines', []):
            t = ''.join(s['text'] for s in ln['spans'])
            if pred(t):
                return fitz.Rect(ln['bbox'])
    raise KeyError('line')


def oca_caption(page, case, ch, k, trn_label, sid_label):
    """Caption blanks: cause, count, TRN, court, county, defendant and SID."""
    c = case.c
    court, county = ch['court'], case.c['arrests'][k]['county']
    l1 = line_rect(page, lambda t: 'IN THE' in t and 'DISTRICT' in t)
    l2 = line_rect(page, lambda t: t.strip() == 'COURT')
    l3 = line_rect(page, lambda t: 'COUNTY, TEXAS' in t)
    blank_out(page, [fitz.Rect(l1.x0, l1.y0, 600, l1.y1), l2, l3])
    if 'District Court' in court:
        txt(page, l1.x0, l1.y1 - 3, 'IN THE %s DISTRICT' % court.split()[0].upper(), 11.5, 'tibo')
        txt(page, l2.x0, l2.y1 - 3, 'COURT', 11.5, 'tibo')
    else:
        a, b = court_lines(court)
        fit(page, l1.x0, l1.y1 - 3, 'IN THE %s' % a, 600 - l1.x0 - 20, 11.5, 'tibo')
        txt(page, l2.x0, l2.y1 - 3, b, 11.5, 'tibo')
    txt(page, l3.x0, l3.y1 - 3, '%s COUNTY, TEXAS' % county.upper(), 11.5, 'tibo')
    fit(page, 33, l3.y1 - 3, c['name'].upper(), 255, 11, VAL)
    after(page, trn_label, case.trn(k), max_w=150)
    sid = at(page, sid_label)
    txt(page, sid.x1 + 2, sid.y1 - 2.6, case.sid[2:] if sid_label.endswith('TX') else case.sid, 10, VAL)
    return [fact('person_name', c['name']), fact('cause_number', ch['cause']), fact('court', court),
            fact('county', county), fact('trn', case.trn(k)), fact('sid', case.sid)]


def lawyers(case, ch, k):
    county = case.c['arrests'][k]['county']
    return (person('prosecutor', county, ch['cause']), person('defense', case.id, ch['cause']),
            judge(ch['court'], county))


def instrument(ch):
    return 'INDICTMENT' if ch['level'] in FELONY else 'INFORMATION'


def swap_instrument(page, ch):
    """The jury form is printed for an indictment; a misdemeanor was tried on an information."""
    if ch['level'] in FELONY:
        return
    r = at(page, 'INDICTMENT')
    blank_out(page, [r])
    txt(page, r.x0, r.y1 - 3, 'INFORMATION', 11, 'tibo')
    body = page.search_for('INDICTMENT')
    if body:
        blank_out(page, body)
        for b in body:
            txt(page, b.x0, b.y1 - 2.4, 'INFORMATION', 8.4, 'tiro')


# ---------- the OCA forms ----------

def acquittal(case, k, ch, blank):
    doc = fitz.open(blank)
    p = doc[0]
    o = ch['outcome']
    ada, defense, hon = lawyers(case, ch, k)
    county = case.c['arrests'][k]['county']
    facts = oca_caption(p, case, ch, k, 'INCIDENT NO.', 'ID NO.')
    after(p, 'CASE NO.', ch['cause'], max_w=58)
    after(p, 'COUNT', '1', max_w=20)
    after(p, 'HON.', hon.upper(), max_w=140)
    dj = at(p, 'Date Judgment')
    fit(p, 410, dj.y1 + 1, mdy(o['date']), 160, 10, VAL)
    st = at(p, 'Attorney for State:')
    fit(p, 127, st.y1 - 2.6, ada, 170, 10, VAL)
    fit(p, 410, st.y1 - 2.6, defense, 170, 10, VAL)
    after(p, 'Charged Offense:', ch['offense'].upper(), below=True, max_w=540)
    after(p, 'Statute for Offense:', ch['statute'], below=True, max_w=260)
    swap_instrument(p, ch)
    trial = line_rect(p, lambda t: t.startswith('This cause was called for trial'))
    blank_out(p, [trial])
    p.insert_text((trial.x0, trial.y1 - 2.4), 'This cause was called for trial in %s County, Texas.  The State appeared by '
                  'her District Attorney.' % county, fontsize=9, fontname='CENSCBK', fontfile=FONTS + 'CENSCBK.TTF')
    tick(p, 'The Defendant appeared in person with Counsel.')
    after(p, 'Signed and entered on', long_date(o['date']), max_w=130, size=11)
    jp = at(p, 'JUDGE PRESIDING')
    sign_pdf(p, jp.x0 + 20, jp.y0 - 16, hon, case.id + 'acq' + ch['cause'], height=26)
    after(p, 'Clerk:', person('deputy', county, ch['cause']), max_w=200)
    file = case.fname('judgment-of-acquittal')
    filing_mark(case, doc, file, o['date'], county, ch['court'], (0, 330, 655))
    finish_typed(case, doc, file, 'Judgment of Acquittal by Jury', 'acquittal')
    case.add(file, 1, 'acquittal_judgment', 'Judgment of Acquittal by Jury', facts + [
        fact('offense', ch['offense']), fact('statute', ch['statute']), fact('disposition', 'acquitted'),
        fact('disposition_date', o['date']), fact('judge', hon)])


def deferred_order(case, k, ch, blank):
    doc = fitz.open(blank)
    p = doc[0]
    o = ch['outcome']
    ada, defense, hon = lawyers(case, ch, k)
    county = case.c['arrests'][k]['county']
    facts = oca_caption(p, case, ch, k, 'INCIDENT NO./TRN:', 'NO.: TX')
    after(p, 'CASE NO.', ch['cause'], max_w=at(p, 'COUNT NO.').x0 - at(p, 'CASE NO.').x1 - 8)
    after(p, 'COUNT NO.', '1', max_w=20)
    jp = at(p, 'Judge Presiding:')
    fit(p, 127, jp.y1 - 2.6, 'HON. ' + hon.upper(), 170, 10, VAL)
    dp = at(p, 'Date Proceedings')
    fit(p, 410, dp.y1 + 1.5, mdy(o['plea_date']), 160, 10, VAL)
    st = at(p, 'Attorney for State:')
    fit(p, 127, st.y1 - 2.6, ada, 170, 10, VAL)
    fit(p, 410, st.y1 - 2.6, defense, 170, 10, VAL)
    after(p, 'Offense:', ch['offense'].upper(), below=True, max_w=540)
    after(p, 'Charging Instrument:', instrument(ch), max_w=180)
    after(p, 'Statute for Offense:', ch['statute'], below=True, max_w=250)
    after(p, 'Date of Offense:', mdy(ch['offense_date']), below=True, max_w=150)
    after(p, 'entered the plea below:', o['plea'].upper(), below=True, x=219, max_w=200)
    after(p, 'Degree of Offense:', LEVEL_LABEL[ch['level']].upper(), below=True, max_w=250)
    after(p, 'COMMUNITY SUPERVISION:', o['period'].upper(), max_w=80, dx=3)
    fines = at(p, 'Fines:')
    txt(p, fines.x0 + 9, fines.y1 + 10.5, '%d.00' % case.rnd('fine', ch['cause']).choice([200, 300, 500]), 10, VAL)
    costs = at(p, 'Court Costs:')
    txt(p, costs.x0 + 9, costs.y1 + 11, '%d.00' % case.rnd('cost', ch['cause']).choice([290, 304, 317]), 10, VAL)
    tick(p, 'Defendant appeared with Counsel.', dx=-9.5)
    p2 = doc[1]
    tick(p2, 'General Fine')
    sp = at(p2, 'special findings or orders apply')
    blank_out(p2, [fitz.Rect(27, sp.y1 + 9, 60, sp.y1 + 24)])
    para(p2, 30, sp.y1 + 20, o['findings'] or 'None.', 540, 10, VAL)
    after(p2, 'Signed on', long_date(o['plea_date']), max_w=160, size=11)
    jp2 = at(p2, 'JUDGE PRESIDING')
    sign_pdf(p2, jp2.x0 + 20, jp2.y0 - 16, hon, case.id + 'def' + ch['cause'], height=26)
    file = case.fname('order-of-deferred-adjudication')
    filing_mark(case, doc, file, o['plea_date'], county, ch['court'], (1, 40, 560))
    finish_typed(case, doc, file, 'Order of Deferred Adjudication', 'deferred')
    case.add(file, 2, 'deferred_adjudication_order', 'Order of Deferred Adjudication', facts + [
        fact('offense', ch['offense']), fact('statute', ch['statute']), fact('offense_level', ch['level']),
        fact('offense_date', ch['offense_date']), fact('plea', o['plea']), fact('plea_date', o['plea_date']),
        fact('supervision_period', o['period']), fact('disposition', 'deferred_adjudication'), fact('judge', hon),
        fact('disposition_date', o['plea_date'])])


def discharge_order(case, k, ch, blank):
    """OCA's discharge order, second box: discharged, and the proceedings dismissed."""
    doc = fitz.open(blank)
    p = doc[0]
    o = ch['outcome']
    c = case.c
    county = c['arrests'][k]['county']
    _, _, hon = lawyers(case, ch, k)
    after(p, 'CASE NO.', ch['cause'], max_w=90, size=11)
    place = p.search_for('Click or tap here to enter text.')
    blank_out(p, place)
    court = ch['court'].upper()
    top = place[0]
    if fitz.get_text_length(court, fontname=VAL, fontsize=11) < 600 - top.x0 - 20:
        txt(p, top.x0, top.y1 - 2.5, court, 11, VAL)
    else:
        a, b = court_lines(ch['court'])
        txt(p, top.x0, top.y1 - 2.5, a, 11, VAL)
        txt(p, top.x0, top.y1 + 12, b, 11, VAL)
    dl = line_rect(p, lambda t: ', Defendant' in t)
    ol = line_rect(p, lambda t: 'COUNTY, TEXAS' in t)
    blank_out(p, [dl, ol])
    name = '%s, Defendant' % c['name'].upper()
    w = fitz.get_text_length(name, fontname='tibo', fontsize=11)
    txt(p, max(40, dl.x1 - w), dl.y1 - 3, name, 11, 'tibo')
    txt(p, ol.x0, ol.y1 - 3, 'OF %s COUNTY, TEXAS' % county.upper(), 11, 'tibo')
    title = at(p, 'ORDER OF DISCHARGE')
    fit(p, 72, title.y0 - 12, 'Offense: %s' % ch['offense'].upper(), 470, 10, VAL)
    boxes = p.search_for('\u2610')
    b = boxes[1]
    txt(p, b.x0 + 1, b.y1 - 2, 'X', 12, 'hebo')
    signed = place[-1]
    txt(p, signed.x0, signed.y1 - 2.5, long_date(o['discharge_date']), 11, VAL)
    jp = at(p, 'JUDGE PRESIDING')
    sign_pdf(p, jp.x0 + 10, jp.y0 - 15, hon, case.id + 'dis' + ch['cause'], height=26)
    fit(p, jp.x0, jp.y1 + 11, 'HON. ' + hon.upper(), 200, 9, 'tiro')
    file = case.fname('order-of-discharge')
    filing_mark(case, doc, file, o['discharge_date'], county, ch['court'], (0, 70, 600))
    finish_typed(case, doc, file, 'Order of Discharge from Community Supervision', 'discharge')
    case.add(file, 1, 'discharge_order', 'Order of Discharge from Community Supervision (Probation)', [
        fact('person_name', c['name']), fact('cause_number', ch['cause']), fact('court', ch['court']),
        fact('county', county), fact('offense', ch['offense']), fact('disposition', 'discharged'),
        fact('disposition_date', o['discharge_date']), fact('judge', hon)])


def conviction(case, k, ch, blank):
    doc = fitz.open(blank)
    p = doc[0]
    o = ch['outcome']
    ada, defense, hon = lawyers(case, ch, k)
    county = case.c['arrests'][k]['county']
    felony = ch['level'] in FELONY
    facts = oca_caption(p, case, ch, k, 'INCIDENT NO. /TRN:', 'NO.: TX')
    after(p, 'CAUSE NO.', ch['cause'], max_w=at(p, 'COUNT NO.').x0 - at(p, 'CAUSE NO.').x1 - 8)
    after(p, 'COUNT NO.', '1', max_w=20)
    jp = at(p, 'Judge Presiding:')
    fit(p, 127, jp.y1 - 2.6, 'HON. ' + hon.upper(), 170, 10, VAL)
    ds = at(p, 'Date Sentence')
    fit(p, 410, ds.y1 + 1.5, mdy(o['date']), 160, 10, VAL)
    st = at(p, 'Attorney for State:')
    fit(p, 127, st.y1 - 2.6, ada, 170, 10, VAL)
    fit(p, 410, st.y1 - 2.6, defense, 170, 10, VAL)
    after(p, 'Offense for which Defendant Convicted:', ch['offense'].upper(), below=True, max_w=540)
    after(p, 'Charging Instrument:', instrument(ch), max_w=150)
    after(p, 'Statute for Offense:', ch['statute'], below=True, max_w=270)
    after(p, 'Date of Offense:', mdy(ch['offense_date']), below=True, max_w=150)
    after(p, 'Plea to Offense:', o['plea'].upper(), below=True, max_w=200)
    after(p, 'Degree of Offense:', LEVEL_LABEL[ch['level']].upper(), below=True, max_w=250)
    pp = at(p, 'Punishment and Place')
    fit(p, 146, pp.y1 + 4, o['sentence'].upper(), 430, 9.5, VAL)
    dc = at(p, 'DATE SENTENCE COMMENCES:')
    fit(p, 196, dc.y1 + 6, mdy(o['date']), 70, 10, VAL)
    fines = at(p, 'Fines:')
    fine = o['sentence'].split('$')[1].split()[0] if '$' in o['sentence'] else '0'
    txt(p, fines.x0 + 9, fines.y1 + 13, fine.rstrip(',') + '.00', 10, VAL)
    costs = at(p, 'Court Costs:')
    txt(p, costs.x0 + 9, costs.y1 + 15, '%d.00' % case.rnd('cost', ch['cause']).choice([290, 304, 317]), 10, VAL)
    tick(p, 'Defendant appeared with counsel.', dx=-9.5)
    p2 = doc[1]
    for label in ['Confinement in State Jail or Institutional Division' if felony else 'Confinement / Confinement in Lieu',
                  'sentence EXECUTED', 'General Fine'] + (['affirmative finding that Defendant has been found guilty of a felony'] if felony else []):
        r = at(p2, label)
        txt(p2, 33.6, r.y1 - 2.2, 'X', 10, 'hebo')  # the line's own check box, at the margin
    after(p2, 'Date Judgment Entered:', long_date(o['date']), max_w=200, size=11)
    p3 = doc[2]
    jp3 = at(p3, 'JUDGE PRESIDING')
    sign_pdf(p3, jp3.x0, jp3.y0 - 14, hon, case.id + 'conv' + ch['cause'], height=26)
    file = case.fname('judgment-of-conviction')
    filing_mark(case, doc, file, o['date'], county, ch['court'], (2, 60, 330))
    finish_typed(case, doc, file, 'Judgment of Conviction by Court - Waiver of Jury Trial', 'conviction')
    case.add(file, 3, 'judgment_of_conviction', 'Judgment of Conviction by Court\u2014Waiver of Jury Trial', facts + [
        fact('offense', ch['offense']), fact('statute', ch['statute']), fact('offense_level', ch['level']),
        fact('offense_date', ch['offense_date']), fact('plea', o['plea']), fact('disposition', 'convicted'),
        fact('disposition_date', o['date']), fact('sentence', o['sentence']), fact('judge', hon)])


# ---------- the Motion to Dismiss and Order (Travis County Courts at Law layout) ----------

BOX = {'evidence': 'Dismissal box_1', 'convicted': 'Dismissal box_2', 'other': 'Dismissal box_8'}


def motion_to_dismiss(case, k, ch, blank):
    doc = fitz.open(blank)
    p = doc[0]
    o = ch['outcome']
    c = case.c
    county = c['arrests'][k]['county']
    ada, _, hon = lawyers(case, ch, k)
    rects = {}
    for w in p.widgets():
        rects.setdefault(w.field_name, []).append(fitz.Rect(w.rect))
    for w in list(p.widgets()):
        p.delete_widget(w)
    # the court lines: this county and this court instead of Travis County's Court at Law
    lines = [line_rect(p, lambda t: t.startswith('IN THE COUNTY COURT')),
             line_rect(p, lambda t: t.startswith('AT LAW NO')),
             line_rect(p, lambda t: t.startswith('TRAVIS COUNTY')),
             line_rect(p, lambda t: t.startswith('Judge of the County Court')),
             line_rect(p, lambda t: t.startswith('No.') and 'Travis' in t)]
    blank_out(p, lines)
    if 'District Court' in ch['court']:
        top, mid = 'IN THE %s' % ch['court'].upper().replace(' COURT', ''), 'COURT OF'
    else:
        a, b = court_lines(ch['court'])
        top, mid = 'IN THE %s' % a, '%s OF' % b
    for ln, t in zip(lines[:3], [top, mid, '%s COUNTY, TEXAS' % county.upper()]):
        fit(p, ln.x0, ln.y1 - 2.5, t, 600 - ln.x0 - 14, 9.9, 'tiro')
    fit(p, lines[3].x0, lines[3].y1 - 3, 'Judge of the %s' % ch['court'], 290, 12, 'tiro')
    txt(p, lines[4].x0, lines[4].y1 - 3, 'of %s County, Texas' % county, 12, 'tiro')

    def put(name, value, size=11, i=0, dy=3):
        r = rects[name][i]
        fit(p, r.x0 + 2, r.y1 - dy, value, r.width - 4, size, 'tiro')

    put('Dismissal Cause No', ch['cause'], 12)
    put('Dismissal vs', c['name'].upper(), 11)
    put('Dismissal Offense', ch['offense'].upper(), 11)
    for n in range(1, 9):  # the check boxes were drawn by the form's fields
        p.draw_rect(rects['Dismissal box_%d' % n][0], color=(0, 0, 0), width=0.6)
    br = rects[BOX[o['box']]][0]
    txt(p, br.x0 + 6, br.y1 - 1, 'X', 10, 'hebo')
    why = o['why'] or (o['reason'][0].upper() + o['reason'][1:] + '.')
    if o['box'] == 'convicted':
        put('Dismissal Text2', 'Cause No. %s' % o['reason'].split('Cause No. ')[1].split(',')[0], 10, dy=2)
    elif o['box'] == 'other':
        put('Dismissal Dismissal Text1', 'See below.', 10, dy=2)
    fit(p, 52, 456, why, 515, 11, 'tiro')
    sign_pdf(p, rects['DismissalAtty Signature'][0].x0 + 10, rects['DismissalAtty Signature'][0].y1 - 2, ada,
             case.id + 'ada' + ch['cause'], height=22)
    put('Respectfully submitted', '%s, Assistant %s' % (ada, prosecutor_office(county, ch['level'])[1]), 9.5)
    signed = plus(o['date'], -case.rnd('mtd', ch['cause']).choice([0, 0, 1, 2, 5]))
    put('Dismissal Date Signed', mdy(signed), 11)
    x = d(o['date'])
    put('Dismissal day of', ordinal(x.day), 11)
    put('Dismissal undefined', MONTHS[x.month - 1], 11)
    put('Dismissal and the same having been considered it is therefore ORDERED ADJUDGED and', str(x.year)[2:], 11)
    jr = rects['Dismissal Judge Signature'][0]
    sign_pdf(p, jr.x0 + 30, jr.y1 - 3, hon, case.id + 'mtdj' + ch['cause'], height=26)
    file = case.fname('motion-and-order-to-dismiss')
    filing_mark(case, doc, file, o['date'], county, ch['court'], (0, 40, 14))
    finish_typed(case, doc, file, 'Motion to Dismiss and Order', 'motion')
    case.add(file, 1, 'dismissal_order', 'Motion to Dismiss', [
        fact('person_name', c['name']), fact('cause_number', ch['cause']), fact('court', ch['court']),
        fact('county', county), fact('offense', ch['offense']), fact('disposition', 'dismissed'),
        fact('disposition_date', o['date']), fact('dismissal_reason', o['reason'])])
