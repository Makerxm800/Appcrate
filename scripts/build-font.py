#!/usr/bin/env python3
"""Build Appcrate Sans (needs: pip install fonttools brotli) — modified derivative of Oxanium (SIL OFL 1.1).

Modifications vs Oxanium, applied to every weight:
- Optical scale x1.045 (Oxanium cap/x-height run small vs the old UI font)
- Tile dots: i/j/period/colon/!/ ?/ellipsis/dieresis dots redrawn as
  larger cut-corner squares (app-tile motif)
- '7' gains a crossbar; '0' gains a square tile dot in its counter
- 'Q' tail extended below the baseline; 'g' descender hook flattened
- Tabular figures enforced (equal advances, centred)
- New glyphs drawn for UI symbols Oxanium lacks: check, arrows,
  magnifier, house, reload, warning triangle, right triangle
"""
import math, os, sys
from fontTools.ttLib import TTFont, newTable
from fontTools.ttLib.tables._g_l_y_f import Glyph, GlyphCoordinates
from fontTools.varLib.instancer import instantiateVariableFont
from fontTools import subset

APP = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
OUT = os.path.join(APP, 'src/renderer/fonts')
SCALE = 1.045
WEIGHTS = [(400, 'Regular'), (500, 'Medium'), (600, 'SemiBold'), (700, 'Bold'), (800, 'ExtraBold')]

def contours_of(g, glyf):
    coords, end, flags = g.getCoordinates(glyf)
    out, start = [], 0
    for e in end:
        out.append([(coords[i][0], coords[i][1], flags[i]) for i in range(start, e + 1)])
        start = e + 1
    return out

def set_contours(g, contours):
    coords, end, flags = [], [], []
    for c in contours:
        for x, y, fl in c:
            coords.append((round(x), round(y))); flags.append(fl)
        end.append(len(coords) - 1)
    g.coordinates = GlyphCoordinates(coords)
    g.endPtsOfContours = end
    g.flags = bytearray(flags)
    g.numberOfContours = len(contours)
    from fontTools.ttLib.tables.ttProgram import Program
    g.program = Program()  # point count changed; old hinting would be invalid
    g.program.fromBytecode(b'')
    if coords:
        g.xMin = min(c[0] for c in coords); g.xMax = max(c[0] for c in coords)
        g.yMin = min(c[1] for c in coords); g.yMax = max(c[1] for c in coords)

def signed_area(pts):
    return sum(pts[i][0] * pts[(i + 1) % len(pts)][1] - pts[(i + 1) % len(pts)][0] * pts[i][1]
               for i in range(len(pts))) / 2

def tile_dot(cx, cy, size, ref_pts):
    """Cut-corner square (app tile) centred at cx,cy."""
    h, c = size / 2, size * 0.18
    pts = [(cx - h + c, cy - h), (cx + h - c, cy - h), (cx + h, cy - h + c),
           (cx + h, cy + h - c), (cx + h - c, cy + h), (cx - h + c, cy + h),
           (cx - h, cy + h - c), (cx - h, cy - h + c)]
    if (signed_area(pts) > 0) != (signed_area(ref_pts) > 0):
        pts.reverse()
    return [(x, y, 1) for x, y in pts]

def rect(x0, y0, x1, y1, ref_pts=None):
    pts = [(x0, y0), (x1, y0), (x1, y1), (x0, y1)]
    if ref_pts is not None and (signed_area(pts) > 0) != (signed_area(ref_pts) > 0):
        pts.reverse()
    return [(x, y, 1) for x, y in pts]

def poly(pts):
    return [(x, y, 1) for x, y in pts]

def scale_font(f):
    glyf = f['glyf']
    for name in f.getGlyphOrder():
        g = glyf[name]
        if g.isComposite():
            for comp in g.components:
                comp.x = round(comp.x * SCALE); comp.y = round(comp.y * SCALE)
                if hasattr(comp, 'transform') and comp.transform:
                    (a, b), (c, d) = comp.transform
                    comp.transform = ((a, b), (c, d))  # offsets scaled; glyphs scaled at source
        elif getattr(g, 'numberOfContours', 0) > 0:
            cs = contours_of(g, glyf)
            set_contours(g, [[(x * SCALE, y * SCALE, fl) for x, y, fl in c] for c in cs])
        adv, lsb = f['hmtx'][name]
        f['hmtx'][name] = (round(adv * SCALE), round(lsb * SCALE))
    for attr in ('ascent', 'descent'):
        setattr(f['hhea'], attr, round(getattr(f['hhea'], attr) * SCALE))
    os2 = f['OS/2']
    for attr in ('sTypoAscender', 'sTypoDescender', 'usWinAscent', 'usWinDescent',
                 'sxHeight', 'sCapHeight'):
        if getattr(os2, attr, None):
            setattr(os2, attr, round(getattr(os2, attr) * SCALE))

DOT_GLYPHS = ['i', 'j', 'period', 'exclam', 'question', 'dieresis', 'dotaccent',
              'Idotaccent', 'Edotaccent', 'Zdotaccent', 'edotaccent', 'zdotaccent']

def tile_dots(f, stem):
    glyf = f['glyf']
    for name in DOT_GLYPHS:
        if name not in glyf:
            continue
        g = glyf[name]
        if g.isComposite() or g.numberOfContours <= 0:
            continue
        cs = contours_of(g, glyf)
        new = []
        for c in cs:
            xs = [p[0] for p in c]; ys = [p[1] for p in c]
            w, h = max(xs) - min(xs), max(ys) - min(ys)
            # a dot: small, roughly square, few points
            if w < 200 and h < 200 and len(c) <= 6:
                size = max(w, h) * 1.12
                new.append(tile_dot((min(xs) + max(xs)) / 2, (min(ys) + max(ys)) / 2, size, c))
            else:
                new.append(c)
        set_contours(g, new)

def modify_letters(f, stem):
    glyf = f['glyf']
    # 7: crossbar through the diagonal
    g = glyf['seven']; cs = contours_of(g, glyf)
    xs = [p[0] for c in cs for p in c]
    bar_y = 330 * SCALE
    cs.append(rect(min(xs) + 10, bar_y, max(xs) - 30, bar_y + stem * 0.82, cs[0]))
    set_contours(g, cs)
    # 0: square tile dot in the counter (same winding as outer -> filled)
    g = glyf['zero']; cs = contours_of(g, glyf)
    xs = [p[0] for p in cs[0]]; ys = [p[1] for p in cs[0]]
    cs.append(tile_dot((min(xs) + max(xs)) / 2, (min(ys) + max(ys)) / 2, stem * 1.25, cs[0]))
    set_contours(g, cs)
    # Q: extend tail below baseline, push right
    g = glyf['Q']; cs = contours_of(g, glyf)
    outer = []
    for x, y, fl in cs[0]:
        if y < 10:
            outer.append((x + 26, y - 46, fl))
        elif y < 130 and x > 380:
            outer.append((x + 14, y - 18, fl))
        else:
            outer.append((x, y, fl))
    cs[0] = outer
    set_contours(g, cs)
    # g: flatten descender hook bottom into a crate-like foot
    g = glyf['g']; cs = contours_of(g, glyf)
    ymin = min(p[1] for p in cs[0])
    cs[0] = [(x, ymin if y < ymin + 26 else y, fl) for x, y, fl in cs[0]]
    set_contours(g, cs)
    # a: square off the top terminal (cut corner -> flat tile edge)
    g = glyf['a']; cs = contours_of(g, glyf)
    ymax = max(p[1] for p in cs[0])
    cs[0] = [(x, ymax if y > ymax - 30 and x < 300 else y, fl) for x, y, fl in cs[0]]
    set_contours(g, cs)

def tabular_digits(f):
    glyf = f['glyf']
    names = ['zero', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine']
    target = max(f['hmtx'][n][0] for n in names)
    for n in names:
        adv, lsb = f['hmtx'][n]
        dx = (target - adv) / 2
        if dx:
            g = glyf[n]
            cs = contours_of(g, glyf)
            set_contours(g, [[(x + dx, y, fl) for x, y, fl in c] for c in cs])
            f['hmtx'][n] = (target, round(lsb + dx))
    return target

def new_glyphs(f, stem):
    """Draw UI symbols Oxanium lacks, in the same squarish language."""
    glyf, hmtx = f['glyf'], f['hmtx']
    s = stem
    defs = {}
    # check mark
    defs[0x2713] = ('checkmark', 640, [poly([(70, 300), (240, 130), (570, 600),
                                             (570 - s * 1.15, 600), (240, 130 + s * 1.5), (70 + s * 0.9, 300 + s * 0.75)])])
    # arrows: shaft + head, drawn pointing right then rotated by point transform
    def arrow(angle):
        pts = [(60, 345 - s / 2), (400, 345 - s / 2), (400, 345 - 150), (600, 345),
               (400, 345 + 150), (400, 345 + s / 2), (60, 345 + s / 2)]
        cx, cy = 330, 345
        rad = math.radians(angle)
        out = []
        for x, y in pts:
            dx, dy = x - cx, y - cy
            out.append((cx + dx * math.cos(rad) - dy * math.sin(rad),
                        cy + dx * math.sin(rad) + dy * math.cos(rad)))
        return [poly(out)]
    defs[0x2192] = ('arrowright', 660, arrow(0))
    defs[0x2190] = ('arrowleft', 660, arrow(180))
    defs[0x2191] = ('arrowup', 660, arrow(90))
    defs[0x2193] = ('arrowdown', 660, arrow(-90))
    defs[0x2197] = ('arrowne', 660, arrow(45))
    # right triangle
    defs[0x25B8] = ('triangleright', 560, [poly([(150, 90), (150, 600), (470, 345)])])
    # house
    defs[0x2302] = ('house', 680, [poly([(340, 660), (640, 380), (540, 380), (540, 40),
                                         (390, 40), (390, 280), (290, 280), (290, 40),
                                         (140, 40), (140, 380), (40, 380)])])
    # magnifier: ring (outer+inner octagon-ish circles) + handle
    def ring(cx, cy, r, ref=None):
        pts = [(cx + r * math.cos(math.radians(a)), cy + r * math.sin(math.radians(a)))
               for a in range(0, 360, 30)]
        if ref is not None and (signed_area(pts) > 0) == (signed_area(ref) > 0):
            pts.reverse()  # counter: opposite winding to outer
        return pts
    outer = ring(290, 400, 235)
    defs[0x2315] = ('magnifier', 680, [poly(outer), poly(ring(290, 400, 235 - s, outer)),
                                       poly([(430, 250), (640, 40), (640 - s * 0.8, 0), (390, 190)])])
    # reload: open ring segment + arrowhead
    seg_outer, seg_inner = [], []
    for a in range(55, 351, 15):
        seg_outer.append((320 + 235 * math.cos(math.radians(a)), 345 + 235 * math.sin(math.radians(a))))
    for a in range(350, 54, -15):
        seg_inner.append((320 + (235 - s) * math.cos(math.radians(a)), 345 + (235 - s) * math.sin(math.radians(a))))
    head = [(320 + 235 * math.cos(math.radians(55)), 345 + 235 * math.sin(math.radians(55))),
            (660, 600), (430, 470)]
    defs[0x21BB] = ('reload', 680, [poly(seg_outer + seg_inner), poly(head)])
    # warning triangle outline + tile dot + bar
    tri = [(340, 680), (650, 60), (30, 60)]
    inner = [(340, 680 - s * 1.9), (30 + s * 1.55, 60 + s), (650 - s * 1.55, 60 + s)]  # opposite winding
    defs[0x26A0] = ('warning', 680, [poly(tri), poly(inner),
                                     rect(340 - s * 0.42, 300, 340 + s * 0.42, 500),
                                     tile_dot(340, 175, s * 1.05, tri)])
    order = f.getGlyphOrder()
    for cp, (name, adv, cs) in defs.items():
        g = Glyph()
        set_contours(g, cs)
        glyf[name] = g
        hmtx[name] = (adv, round(min(p[0] for c in cs for p in c)))
        if name not in order:
            order.append(name)
        for table in f['cmap'].tables:
            if table.isUnicode():
                table.cmap[cp] = name
    f.setGlyphOrder(order)
    f['maxp'].numGlyphs = len(order)

def rename(f, weight, style):
    ps = f'AppcrateSans-{style}'
    names = {
        0: 'Copyright 2019 The Oxanium Project Authors (https://github.com/sevmeyer/oxanium). '
           'Appcrate Sans is a modified derivative of Oxanium, made for Appcrate.',
        1: 'Appcrate Sans', 2: style, 3: f'1.000;Makerxm800;{ps}',
        4: f'Appcrate Sans {style}', 5: 'Version 1.000', 6: ps,
        9: 'Severin Meyer (Oxanium); Appcrate modifications by Makerxm800',
        11: 'https://github.com/Makerxm800/Appcrate',
        13: 'This Font Software is licensed under the SIL Open Font License, Version 1.1. '
            'This license is available with a FAQ at: https://scripts.sil.org/OFL',
        14: 'https://scripts.sil.org/OFL',
        16: 'Appcrate Sans', 17: style,
    }
    name_table = f['name']
    name_table.names = [n for n in name_table.names if n.nameID not in names]
    for nid, value in names.items():
        name_table.setName(value, nid, 3, 1, 0x409)
        name_table.setName(value, nid, 1, 0, 0)
    os2 = f['OS/2']
    os2.usWeightClass = weight
    os2.fsSelection &= ~0x61  # clear italic/bold/regular
    if weight >= 700:
        os2.fsSelection |= 0x20
    elif weight == 400:
        os2.fsSelection |= 0x40
    f['head'].macStyle = 0x01 if weight >= 700 else 0x00
    if 'DSIG' in f:
        del f['DSIG']

UNICODES = (
    list(range(0x20, 0x7F)) + list(range(0xA0, 0x100)) + list(range(0x100, 0x180)) +
    [0x192, 0x2C6, 0x2DC] + list(range(0x2010, 0x2028)) + list(range(0x2030, 0x203B)) +
    [0x20AC, 0x2122, 0x2190, 0x2191, 0x2192, 0x2193, 0x2197, 0x2212, 0x2260, 0x2264,
     0x2265, 0x2302, 0x2315, 0x21BB, 0x25B8, 0x26A0, 0x2713]
)

def main():
    os.makedirs(OUT, exist_ok=True)
    src = os.environ.get('OXANIUM_TTF', '/tmp/Oxanium[wght].ttf')
    if not os.path.exists(src):
        import urllib.request
        urllib.request.urlretrieve(
            'https://github.com/google/fonts/raw/main/ofl/oxanium/Oxanium%5Bwght%5D.ttf', src)
    for weight, style in WEIGHTS:
        f = TTFont(src)
        instantiateVariableFont(f, {'wght': weight}, inplace=True)
        scale_font(f)
        stem = f['glyf']['I'].xMax - f['glyf']['I'].xMin
        tile_dots(f, stem)
        modify_letters(f, stem)
        tabular_digits(f)
        new_glyphs(f, stem)
        rename(f, weight, style)
        # keep an unsubset TTF for preview rendering
        f.save(f'/tmp/appcrate-{weight}.ttf')
        opts = subset.Options(flavor='woff2', layout_features=['kern', 'liga'],
                              hinting=False, desubroutinize=True, notdef_outline=True,
                              name_IDs=['*'], name_legacy=True)
        ss = subset.Subsetter(options=opts)
        ss.populate(unicodes=UNICODES)
        ss.subset(f)
        f.flavor = 'woff2'
        out = os.path.join(OUT, f'appcrate-sans-{weight}.woff2')
        f.save(out)
        print(out, os.path.getsize(out), 'stem', stem)

if __name__ == '__main__':
    main()
