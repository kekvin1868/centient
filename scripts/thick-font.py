# Thickens DotGothic16, which ships in one thin weight, into two real weights for the app's words:
#   uv run --with fonttools --with brotli scripts/thick-font.py [regular bold]
# Each letter is drawn twice, moved sideways by part of a dot (the old bitmap way to make bold): stems get thicker
# while the gap under an i's dot stays open, and every letter but R keeps its width, so lines wrap as before.
# Writes client/src/ui/night/fonts/dot-{400,700}.woff2. Rerun after changing the numbers or updating the package.
import pathlib, sys
from fontTools.pens.recordingPen import DecomposingRecordingPen
from fontTools.pens.transformPen import TransformPen
from fontTools.pens.ttGlyphPen import TTGlyphPen
from fontTools.ttLib import TTFont

ROOT = pathlib.Path(__file__).resolve().parent.parent
SRC = ROOT / 'node_modules/@fontsource/dotgothic16/files/dotgothic16-latin-400-normal.woff2'
OUT = pathlib.Path(sys.argv[3]) if len(sys.argv) > 3 else ROOT / 'apps/centient/client/src/ui/night/fonts'
# How much wider a stem gets, in dots (the face is drawn on a 16-dot grid).
GROW = {400: float(sys.argv[1]), 700: float(sys.argv[2])} if len(sys.argv) > 2 else {400: 0.5, 700: 0.9}
# Letters with stems one dot apart would fill in; they grow by half as much.
TIGHT = {ord(c): 0.5 for c in 'MWmw'}
# Room after R, in dots: the p of every "Rp" would touch it.
AFTER_R = 0.75


def thicken(weight: int, dots: float) -> None:
    font = TTFont(SRC)
    glyphs, full = font.getGlyphSet(), dots * font['head'].unitsPerEm / 16
    tight = {name: TIGHT[code] for code, name in font.getBestCmap().items() if code in TIGHT}
    drawn = {}
    for name in font.getGlyphOrder():
        shape = DecomposingRecordingPen(glyphs)
        glyphs[name].draw(shape)
        pen, shift = TTGlyphPen(None), full * tight.get(name, 1)
        for dx in (-shift / 2, shift / 2):
            shape.replay(TransformPen(pen, (1, 0, 0, 1, round(dx), 0)))
        drawn[name] = pen.glyph()
        if drawn[name].numberOfContours > 0:
            drawn[name].flags[0] |= 0x40  # the two copies overlap: renderers fill them as one shape
    for name, glyph in drawn.items():
        font['glyf'][name] = glyph
        glyph.recalcBounds(font['glyf'])
        # The left gap must match the new outline, or narrow letters (i, l) slide sideways.
        font['hmtx'][name] = (font['hmtx'][name][0], glyph.xMin)
    for table in ('fpgm', 'prep', 'cvt ', 'hdmx', 'VDMX', 'LTSH'):
        if table in font:
            del font[table]  # hints are for the thin outlines
    r, dot = font.getBestCmap()[ord('R')], font['head'].unitsPerEm / 16
    font['hmtx'][r] = (font['hmtx'][r][0] + round(AFTER_R * dot), font['hmtx'][r][1])
    font['OS/2'].usWeightClass = weight
    font.flavor = 'woff2'
    OUT.mkdir(parents=True, exist_ok=True)
    font.save(OUT / f'dot-{weight}.woff2')


for w, d in GROW.items():
    thicken(w, d)
