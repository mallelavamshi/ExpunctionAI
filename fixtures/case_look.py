"""Look at the blanks and at generated pages (for whoever works on the case files).

python fixtures/case_look.py blanks              dump page sizes, widgets and text of every blank
python fixtures/case_look.py render <pdf|jpg>... render pages to PNG in the scratch folder
python fixtures/case_look.py words <pdf> [page]  print words with their boxes
"""
import os
import sys

import pymupdf as fitz

HERE = os.path.dirname(os.path.abspath(__file__))
REPO = os.path.dirname(HERE)
OUT = os.environ.get('CASES_LOOK', 'C:/Users/91830/AppData/Local/Temp/claude/s/725552566267/scratchpad/cases-work')


def blanks():
    import glob
    for p in sorted(glob.glob(os.path.join(REPO, 'forms', 'case-blank', '*', '*.pdf'))) + \
            sorted(glob.glob(os.path.join(REPO, 'forms', 'case-pdf', '*.pdf'))):
        d = fitz.open(p)
        print('=' * 100)
        print(os.path.relpath(p, REPO), 'pages', d.page_count, [tuple(round(x) for x in pg.rect[2:]) for pg in d])
        for pg in d:
            for w in pg.widgets():
                print('  W p%d %-6s %-40r %s %r' % (pg.number + 1, w.field_type_string, w.field_name, tuple(round(x) for x in w.rect), w.on_state() if w.field_type in (2, 5) else ''))


def render(paths):
    os.makedirs(OUT, exist_ok=True)
    for p in paths:
        base = os.path.basename(os.path.dirname(p)) + '__' + os.path.splitext(os.path.basename(p))[0]
        d = fitz.open(p)
        for pg in d:
            out = os.path.join(OUT, '%s-p%d.png' % (base, pg.number + 1))
            pg.get_pixmap(dpi=int(os.environ.get('DPI', '80'))).save(out)
            print(out)


def boxes(p, page=1):
    """Render a page with its form widgets outlined in red."""
    d = fitz.open(p)
    pg = d[page - 1]
    rects = [(w.rect, w.field_name) for w in pg.widgets()]
    for w in list(pg.widgets()):
        pg.delete_widget(w)
    for r, n in rects:
        pg.draw_rect(r, color=(1, 0, 0), width=0.6)
    os.makedirs(OUT, exist_ok=True)
    out = os.path.join(OUT, 'boxes-%s-p%d.png' % (os.path.splitext(os.path.basename(p))[0], page))
    pg.get_pixmap(dpi=int(os.environ.get('DPI', '150'))).save(out)
    print(out)


def lines(p, page=1):
    d = fitz.open(p)
    pg = d[page - 1]
    for b in pg.get_text('dict')['blocks']:
        for ln in b.get('lines', []):
            t = ''.join(s['text'] for s in ln['spans']).replace(' ', '_')
            if t.strip():
                print('%6.1f %6.1f %6.1f %6.1f %r' % (*ln['bbox'], t))


def words(p, page=1):
    d = fitz.open(p)
    pg = d[page - 1]
    for b in pg.get_text('dict')['blocks']:
        for ln in b.get('lines', []):
            for s in ln['spans']:
                print('%6.1f %6.1f %6.1f %6.1f %5.1f %-20s %r' % (*s['bbox'], s['size'], s['font'][:20], s['text']))


if __name__ == '__main__':
    sys.stdout.reconfigure(errors='replace')
    cmd = sys.argv[1]
    if cmd == 'blanks':
        blanks()
    elif cmd == 'render':
        render(sys.argv[2:])
    elif cmd == 'boxes':
        boxes(sys.argv[2], int(sys.argv[3]) if len(sys.argv) > 3 else 1)
    elif cmd == 'lines':
        lines(sys.argv[2], int(sys.argv[3]) if len(sys.argv) > 3 else 1)
    elif cmd == 'words':
        words(sys.argv[2], int(sys.argv[3]) if len(sys.argv) > 3 else 1)
