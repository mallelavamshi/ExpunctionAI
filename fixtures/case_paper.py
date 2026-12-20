"""Drawing helpers for the case files: handwriting on a scanned blank, scan and phone-photo effects,
and typed fills, signatures and clerk's stamps on e-filed PDFs. Used by make_cases.py.

Everything is seeded, so the same inputs give the same pages.
"""
import io
import math
import os
import random

import pymupdf as fitz
from PIL import Image, ImageChops, ImageDraw, ImageEnhance, ImageFilter, ImageFont

from make_fixtures import FOOTER

FONTS = 'C:/Windows/Fonts/'
DPI = 150
S = DPI / 72.0  # points to pixels on a 200 dpi scan
BLUE = (24, 44, 140)
BLACK = (28, 28, 34)
RED = (178, 30, 36)

# Windows handwriting fonts, with a size factor so a "12 pt" hand looks about as big in each.
HANDS = {
    'ink': ('Inkfree.ttf', 1.0),
    'bradley': ('BRADHITC.TTF', 1.0),
    'print': ('segoepr.ttf', 0.86),
    'script': ('segoesc.ttf', 0.84),
    'lucida': ('LHANDW.TTF', 0.8),
    'mistral': ('MISTRAL.TTF', 1.2),
}

_fonts = {}


def font(name, px):
    key = (name, int(px))
    if key not in _fonts:
        _fonts[key] = ImageFont.truetype(FONTS + name, max(6, int(px)))
    return _fonts[key]


def composite(img, layer, x, y):
    """Paste an RGBA layer at (x, y), cropped to the image."""
    x, y = int(round(x)), int(round(y))
    x0, y0 = max(0, x), max(0, y)
    x1, y1 = min(img.width, x + layer.width), min(img.height, y + layer.height)
    if x1 <= x0 or y1 <= y0:
        return
    img.alpha_composite(layer.crop((x0 - x, y0 - y, x1 - x, y1 - y)), dest=(x0, y0))


class Pen:
    """One person's handwriting: a font, an ink, a slant and how unsteady the words sit."""

    def __init__(self, hand, ink, seed, slant=0.1, caps=False, size=1.0):
        self.file, self.factor = HANDS[hand]
        self.hand = hand
        self.ink = ink
        self.rnd = random.Random(seed)
        self.slant = slant
        self.caps = caps
        self.size = size

    def _layer(self, s, px):
        r = self.rnd
        words = s.split(' ')
        pieces = []
        for w in words:
            f = font(self.file, px * self.factor * self.size * r.uniform(0.93, 1.07))
            pieces.append((w, f, r.uniform(-0.07, 0.07) * px, r.randint(205, 245)))
        space = font(self.file, px * self.factor * self.size).getlength(' ')
        width = sum(f.getlength(w) for w, f, _, _ in pieces) + space * 1.1 * len(pieces) + px
        pad = int(px * 0.6)
        h = int(px * 2.4)
        base = int(px * 1.6)
        lay = Image.new('RGBA', (int(width) + 2 * pad, h), (0, 0, 0, 0))
        d = ImageDraw.Draw(lay)
        x = pad
        for w, f, dy, a in pieces:
            d.text((x, base + dy), w, font=f, fill=self.ink + (a,), anchor='ls')
            x += f.getlength(w) + space * r.uniform(0.75, 1.25)
        lay = lay.crop((0, 0, int(x) + pad, h))
        if self.slant:
            lay = lay.transform(lay.size, Image.AFFINE, (1, self.slant, -self.slant * base, 0, 1, 0), resample=Image.BICUBIC)
        return lay, pad, base

    def write(self, img, s, x, y, px, max_w=None, angle=None, mode=None):
        """Write s with its baseline at y (pixels), starting at x; squeeze to max_w like a cramped hand.
        mode: None, or 'scrawl' / 'strike' / 'smudge' to make the value unreadable. Returns the box written."""
        if not s:
            return (x, y, x, y)
        if self.caps:
            s = s.upper()
        if mode == 'scrawl':  # dashed off in a running hand: letters run together
            s = ''.join(c for c in s.lower() if c not in ',.')
            saved = (self.file, self.factor, self.slant)
            self.file, self.factor = HANDS['mistral']
            self.slant = 0.35
        lay, pad, base = self._layer(s, px * (1.25 if mode == 'scrawl' else 1))
        if mode == 'scrawl':
            self.file, self.factor, self.slant = saved
        inner = lay.width - 2 * pad
        if max_w and inner > max_w:
            k = max_w / inner
            ky = 1.0 if k > 0.72 else max(0.72, k + 0.12)
            lay = lay.resize((max(1, int(lay.width * k)), max(1, int(lay.height * ky))), Image.LANCZOS)
            pad, base = int(pad * k), int(base * ky)
        if mode == 'scrawl':
            lay = lay.resize((max(1, int(lay.width * 0.5)), lay.height), Image.LANCZOS).filter(ImageFilter.GaussianBlur(1.1))
            pad = int(pad * 0.5)
        a = self.rnd.uniform(-1.6, 1.6) if angle is None else angle
        if a:
            lay = lay.rotate(a, center=(pad, base), resample=Image.BICUBIC)
        lay = lay.filter(ImageFilter.GaussianBlur(0.35))
        composite(img, lay, x - pad, y - base)
        box = (x, y - px, x + lay.width - 2 * pad, y + px * 0.3)
        if mode:
            unreadable(img, box, self.ink, self.rnd.randrange(10 ** 6), mode)
        return box

    def tick(self, img, x, y, px, kind='check'):
        """A tick in a box whose top-left is (x, y) and side px."""
        r = self.rnd
        lay = Image.new('RGBA', (int(px * 2), int(px * 2)), (0, 0, 0, 0))
        d = ImageDraw.Draw(lay)
        w = max(3, int(px / 7))
        o = px * 0.5
        c = self.ink + (r.randint(215, 245),)
        if kind == 'x':
            d.line((o + px * .1, o + px * .1, o + px * .95, o + px * .95), fill=c, width=w)
            d.line((o + px * .9, o + px * .05, o + px * .1, o + px * .9), fill=c, width=w)
        else:
            d.line((o + px * .05, o + px * .55, o + px * .4, o + px * .95), fill=c, width=w, joint='curve')
            d.line((o + px * .4, o + px * .95, o + px * 1.15, o - px * .2 + r.uniform(-3, 3)), fill=c, width=w, joint='curve')
        lay = lay.filter(ImageFilter.GaussianBlur(0.4))
        composite(img, lay, x - o, y - o)

    def circle(self, img, box):
        x0, y0, x1, y1 = box
        lay = Image.new('RGBA', img.size, (0, 0, 0, 0))
        ImageDraw.Draw(lay).ellipse((x0 - 10, y0 - 6, x1 + 10, y1 + 6), outline=self.ink + (220,), width=4)
        img.alpha_composite(lay.filter(ImageFilter.GaussianBlur(0.5)))

    def sign(self, img, name, x, y, px, max_w=None):
        """A signature: a flowing version of the name and a stroke under it."""
        parts = name.split()
        s = parts[0][0] + '. ' + parts[-1] if self.rnd.random() < 0.5 else name
        box = self.write(img, s, x, y, px, max_w=max_w, angle=self.rnd.uniform(2, 7))
        lay = Image.new('RGBA', img.size, (0, 0, 0, 0))
        d = ImageDraw.Draw(lay)
        x0, x1 = box[0] - 6, min(box[2] + 30, x + (max_w or 9999))
        pts = [(x0 + (x1 - x0) * t / 12, y + 8 + math.sin(t * 1.3 + self.rnd.random()) * 5 - t * 1.5) for t in range(13)]
        d.line(pts, fill=self.ink + (200,), width=3, joint='curve')
        img.alpha_composite(lay.filter(ImageFilter.GaussianBlur(0.5)))
        return box


def unreadable(img, box, ink, seed, mode):
    """Make what was written in box unreadable: a heavy strike-through, a smear, or nothing more for a scrawl."""
    r = random.Random(seed)
    x0, y0, x1, y1 = [int(v) for v in box]
    if mode == 'strike':
        lay = Image.new('RGBA', img.size, (0, 0, 0, 0))
        d = ImageDraw.Draw(lay)
        for _ in range(3):
            pts = []
            x = x0 - 6
            while x < x1 + 6:
                pts.append((x, r.randint(y0 - 4, y1 + 2)))
                x += r.randint(7, 14)
            d.line(pts, fill=ink + (235,), width=5, joint='curve')
        img.alpha_composite(lay.filter(ImageFilter.GaussianBlur(0.6)))
    elif mode == 'smudge':
        region = img.crop((x0 - 8, y0 - 8, x1 + 8, y1 + 8))
        region = region.filter(ImageFilter.GaussianBlur(7))
        img.paste(region, (x0 - 8, y0 - 8))
        lay = Image.new('RGBA', img.size, (0, 0, 0, 0))
        ImageDraw.Draw(lay).ellipse((x0 - 14, y0 - 10, x1 + 14, y1 + 10), fill=(60, 60, 70, 95))
        img.alpha_composite(lay.filter(ImageFilter.GaussianBlur(10)))
    elif mode == 'scrawl':
        lay = Image.new('RGBA', img.size, (0, 0, 0, 0))
        d = ImageDraw.Draw(lay)
        pts = [(x0 + (x1 - x0) * t / 20, (y0 + y1) / 2 + math.sin(t * 2.1) * (y1 - y0) * 0.45) for t in range(21)]
        d.line(pts, fill=ink + (215,), width=3, joint='curve')
        img.alpha_composite(lay.filter(ImageFilter.GaussianBlur(0.5)))


# ---------- blank pages as images ----------

def raster(page, dpi=DPI):
    pix = page.get_pixmap(dpi=dpi, alpha=False)
    return Image.frombytes('RGB', (pix.width, pix.height), pix.samples).convert('RGBA')


def mark_image(img):
    """The FICTIONAL mark, small, in the bottom-left corner of a scanned page."""
    ImageDraw.Draw(img).text((60, img.height - 30), FOOTER, font=font('arial.ttf', 12), fill=(110, 110, 110, 255))


# ---------- scans and photos ----------

def scan(img, seed, color=False, skew=0.0, light=0.0, light_angle=0, contrast=1.0, brightness=1.0, blur=0.6,
         noise=2500, lowres=1.0, streak=False, holes=False, fax=None, rot=0, jpeg=None, tint=(246, 245, 240)):
    """Turn a clean page into a scanned page. Returns (image bytes, landscape?)."""
    r = random.Random(seed)
    im = Image.new('RGB', img.size, tint)
    im.paste(img.convert('RGB'), mask=img.split()[3])
    im = ImageChops.multiply(im, Image.new('RGB', im.size, tint))
    if holes:  # punched for a binder before it was scanned
        d = ImageDraw.Draw(im)
        for cy in (im.height * 0.12, im.height * 0.5, im.height * 0.88):
            d.ellipse((38, cy - 26, 90, cy + 26), fill=(52, 52, 52))
    if skew:
        im = im.rotate(skew, resample=Image.BICUBIC, fillcolor=(236, 236, 232))
    if light:
        g = Image.linear_gradient('L').rotate(light_angle).resize(im.size)
        g = g.point(lambda v: int(255 - (255 - v) * light))
        im = ImageChops.multiply(im, Image.merge('RGB', (g, g, g)))
    if streak:  # a dirty drum leaves a stripe down the page
        d = ImageDraw.Draw(im, 'RGBA')
        x = r.randrange(200, im.width - 200)
        d.rectangle((x, 0, x + r.randint(3, 9), im.height), fill=(40, 40, 40, r.randint(25, 60)))
        x = r.randrange(200, im.width - 200)
        d.rectangle((x, 0, x + 2, im.height), fill=(255, 255, 255, 90))
    if contrast != 1.0:
        im = ImageEnhance.Contrast(im).enhance(contrast)
    if brightness != 1.0:
        im = ImageEnhance.Brightness(im).enhance(brightness)
    d = ImageDraw.Draw(im)
    for _ in range(noise):
        v = r.randrange(80, 205)
        d.point((r.randrange(im.width), r.randrange(im.height)), fill=(v, v, v))
    if lowres < 1.0:
        im = im.resize((int(im.width * lowres), int(im.height * lowres)), Image.BILINEAR).resize(im.size, Image.BILINEAR)
    if blur:
        im = im.filter(ImageFilter.GaussianBlur(blur))
    if fax:  # fax: thresholded to black and white, with the sending machine's header line
        g = im.convert('L').resize((im.width // 2, im.height // 2), Image.BILINEAR)
        g = g.point(lambda v: 255 if v > 150 else 0).resize(im.size, Image.NEAREST)
        im = g.convert('RGB')
        ImageDraw.Draw(im).text((60, 18), fax, font=font('cour.ttf', 26), fill=(0, 0, 0))
        color = False
    if rot:
        im = im.rotate(rot, expand=True)
    if not color:
        im = im.convert('L')
    buf = io.BytesIO()
    if jpeg:
        im.save(buf, 'JPEG', quality=jpeg)
    else:
        im.save(buf, 'PNG', optimize=True)
    return buf.getvalue(), im.width > im.height


def _perspective_coeffs(src, dst):
    """Coefficients for Image.transform(PERSPECTIVE) that map output points dst to input points src."""
    m = []
    for (x, y), (u, v) in zip(dst, src):
        m.append([x, y, 1, 0, 0, 0, -u * x, -u * y, u])
        m.append([0, 0, 0, x, y, 1, -v * x, -v * y, v])
    n = 8
    for i in range(n):  # Gaussian elimination
        p = max(range(i, n), key=lambda k: abs(m[k][i]))
        m[i], m[p] = m[p], m[i]
        for k in range(n):
            if k != i:
                f = m[k][i] / m[i][i]
                m[k] = [a - f * b for a, b in zip(m[k], m[i])]
    return [m[i][n] / m[i][i] for i in range(n)]


def photo(img, seed, desk=(92, 70, 52)):
    """A phone photo of a page lying on a desk: tilted in perspective, shadowed, JPEG. Returns jpg bytes."""
    r = random.Random(seed)
    page = Image.new('RGB', img.size, (248, 247, 242))
    page.paste(img.convert('RGB'), mask=img.split()[3])
    W, H = 1500, 2000
    out = Image.new('RGB', (W, H), desk)
    d = ImageDraw.Draw(out)
    for _ in range(140):  # wood grain
        y = r.randrange(H)
        c = tuple(max(0, min(255, v + r.randint(-18, 12))) for v in desk)
        d.line((0, y, W, y + r.randint(-40, 40)), fill=c, width=r.randint(2, 7))
    out = out.filter(ImageFilter.GaussianBlur(2))
    pw, ph = page.size
    quad = [(r.randint(90, 190), r.randint(80, 170)), (W - r.randint(70, 170), r.randint(110, 210)),
            (W - r.randint(30, 120), H - r.randint(60, 150)), (r.randint(40, 140), H - r.randint(90, 180))]
    coeffs = _perspective_coeffs([(0, 0), (pw, 0), (pw, ph), (0, ph)], quad)
    warped = page.transform((W, H), Image.PERSPECTIVE, coeffs, resample=Image.BICUBIC)
    mask = Image.new('L', page.size, 255).transform((W, H), Image.PERSPECTIVE, coeffs, resample=Image.BICUBIC)
    shadow = Image.new('L', (W, H), 0)
    ImageDraw.Draw(shadow).polygon([(x + 22, y + 26) for x, y in quad], fill=150)
    out = Image.composite(Image.new('RGB', (W, H), (25, 20, 16)), out, shadow.filter(ImageFilter.GaussianBlur(24)))
    out = Image.composite(warped, out, mask)
    g = Image.radial_gradient('L').resize((int(W * 1.6), int(H * 1.6)))
    ox, oy = r.randint(0, int(W * 0.6)), r.randint(0, int(H * 0.6))
    g = g.crop((ox, oy, ox + W, oy + H)).point(lambda v: int(255 - v * 0.42))
    out = ImageChops.multiply(out, Image.merge('RGB', (g, g, g)))
    hand = Image.new('L', (W, H), 0)  # the phone's shadow across a corner
    ImageDraw.Draw(hand).ellipse((r.randint(-500, -200), H - r.randint(700, 1000), r.randint(500, 800), H + 600), fill=90)
    out = Image.composite(Image.new('RGB', (W, H), (30, 26, 22)), out, hand.filter(ImageFilter.GaussianBlur(70)))
    out = ImageEnhance.Color(out).enhance(0.9).filter(ImageFilter.GaussianBlur(0.9))
    buf = io.BytesIO()
    out.save(buf, 'JPEG', quality=70)
    return buf.getvalue()


def image_pdf(path, pages, title):
    """pages: list of (image bytes, landscape, invisible OCR text or None). Image only, like a scanner makes."""
    doc = fitz.open()
    for data, landscape, ocr in pages:
        pw, ph = (792, 612) if landscape else (612, 792)
        page = doc.new_page(width=pw, height=ph)
        page.insert_image(page.rect, stream=data)
        if ocr:  # a bad OCR layer, invisible like a real one (render mode 3)
            y = 64
            for ln in ocr.splitlines():
                page.insert_text((54, y), ln, fontsize=9, render_mode=3)
                y += 13
    meta(doc, title, 'Scanner (fictional)')
    doc.save(path, garbage=3, deflate=True, no_new_id=True)
    doc.close()


def meta(doc, title, producer):
    doc.set_metadata({'title': title, 'producer': producer, 'creator': producer, 'author': '',
                      'creationDate': '', 'modDate': '', 'subject': '', 'keywords': ''})


# ---------- typed fills on PDF pages ----------

def txt(page, x, y, s, size=10, font_name='tiro', color=(0, 0, 0)):
    page.insert_text((x, y), s, fontsize=size, fontname=font_name, color=color)


def fit(page, x, y, s, max_w, size=10, font_name='tiro', color=(0, 0, 0), min_size=6.5):
    """Typed text that shrinks to fit max_w points."""
    while size > min_size and fitz.get_text_length(s, fontname=font_name, fontsize=size) > max_w:
        size -= 0.25
    txt(page, x, y, s, size, font_name, color)


def para(page, x, y, s, width, size=10, font_name='tiro', lead=None):
    """Wrapped typed text; returns the y below it."""
    lead = lead or size * 1.35
    words = s.split()
    line = ''
    for w in words:
        t = (line + ' ' + w).strip()
        if fitz.get_text_length(t, fontname=font_name, fontsize=size) > width and line:
            txt(page, x, y, line, size, font_name)
            y += lead
            line = w
        else:
            line = t
    if line:
        txt(page, x, y, line, size, font_name)
        y += lead
    return y


def blank_out(page, rects):
    for r in rects:
        page.add_redact_annot(r, fill=(1, 1, 1))
    page.apply_redactions(images=fitz.PDF_REDACT_IMAGE_NONE, graphics=fitz.PDF_REDACT_LINE_ART_NONE)


def find_line(page, fragment):
    """The text line containing fragment: (bbox, text, size, font, origin)."""
    for b in page.get_text('dict')['blocks']:
        for ln in b.get('lines', []):
            t = ''.join(s['text'] for s in ln['spans'])
            if fragment in t:
                s0 = ln['spans'][0]
                return fitz.Rect(ln['bbox']), t, s0['size'], s0['font'], s0['origin']
    raise KeyError('no line with %r' % fragment)


def rewrite_lines(page, swaps, fontfile=None, bold_fontfile=None, base_font='tiro', bold_font='tibo'):
    """Replace whole printed lines: swaps is a list of (fragment, new text or a function of the old text).
    The new line is set in the same size, at the same place."""
    found = []
    for frag, new in swaps:
        rect, old, size, fname, origin = find_line(page, frag)
        found.append((rect, new(old) if callable(new) else new, size, 'Bold' in fname, origin))
    blank_out(page, [f[0] for f in found])
    for rect, text, size, bold, origin in found:
        if fontfile:
            ff = bold_fontfile if bold and bold_fontfile else fontfile
            page.insert_text(origin, text, fontsize=size, fontname=os.path.splitext(os.path.basename(ff))[0], fontfile=ff)
        else:
            page.insert_text(origin, text, fontsize=size, fontname=bold_font if bold else base_font)


def mark_pdf(page):
    """The FICTIONAL mark: small, at the bottom-right edge of a typed page, in its text layer."""
    w = fitz.get_text_length(FOOTER, fontname='helv', fontsize=5)
    page.insert_text((page.rect.width - 18 - w, page.rect.height - 7), FOOTER, fontsize=5, fontname='helv', color=(0.35, 0.35, 0.35))


def handwriting_png(name, pen, px=70, width=None):
    """A signature as a transparent PNG, for an e-filed paper."""
    lay = Image.new('RGBA', (int(px * 0.6 * len(name)) + 260, int(px * 2.2)), (0, 0, 0, 0))
    pen.sign(lay, name, 40, int(px * 1.5), px, max_w=width)
    bbox = lay.getbbox() or (0, 0, 10, 10)
    lay = lay.crop(bbox)
    buf = io.BytesIO()
    lay.save(buf, 'PNG')
    return buf.getvalue(), lay.size


def sign_pdf(page, x, y_line, name, seed, height=30, max_w=180, hand=None, ink=None):
    """A handwritten signature image sitting on a signature line at y_line (points)."""
    r = random.Random(seed)
    pen = Pen(hand or r.choice(['mistral', 'script', 'bradley']), ink or r.choice([BLACK, BLUE, BLUE]), seed, slant=0.15)
    png, (w, h) = handwriting_png(name, pen)
    k = height / h
    if w * k > max_w:
        k = max_w / w
    rect = fitz.Rect(x, y_line - h * k * 0.8, x + w * k, y_line + h * k * 0.2)
    page.insert_image(rect, stream=png, overlay=True)


def stamp_pdf(page, x, y, lines, color=(0.70, 0.12, 0.14), angle=0.0, size=8.0):
    """A clerk's rubber stamp: bordered lines of capitals, a little crooked, in the text layer."""
    widths = [fitz.get_text_length(t, fontname='hebo', fontsize=size * (1.5 if i == 0 else 1)) for i, t in enumerate(lines)]
    w = max(widths) + 16
    h = sum(size * (1.5 if i == 0 else 1) * 1.3 for i in range(len(lines))) + 10
    pivot = fitz.Point(x, y)
    mat = fitz.Matrix(angle)
    shape = page.new_shape()
    shape.draw_rect(fitz.Rect(x, y, x + w, y + h))
    shape.finish(color=color, width=1.6, morph=(pivot, mat))
    shape.draw_rect(fitz.Rect(x + 2.5, y + 2.5, x + w - 2.5, y + h - 2.5))
    shape.finish(color=color, width=0.5, morph=(pivot, mat))
    yy = y + 6
    for i, t in enumerate(lines):
        sz = size * (1.5 if i == 0 else 1)
        yy += sz * 1.15
        shape.insert_text(fitz.Point(x + (w - widths[i]) / 2, yy), t, fontsize=sz, fontname='hebo', color=color,
                          morph=(pivot, mat))
        yy += sz * 0.15
    shape.commit()
    return fitz.Rect(x, y, x + w, y + h)


def efile_header(page, lines, x=None, y=14, size=6.5):
    """The e-filing system's stamp in the top-right margin (plain text, as Texas clerks add it)."""
    width = max(fitz.get_text_length(t, fontname='helv', fontsize=size) for t in lines)
    x = x if x is not None else page.rect.width - 24 - width
    for t in lines:
        page.insert_text((x, y), t, fontsize=size, fontname='helv', color=(0.1, 0.1, 0.1))
        y += size * 1.2
