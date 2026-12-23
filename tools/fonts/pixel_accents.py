"""Builds our corrected copies of Pixelify Sans: the letters it gets wrong, and its ligatures.

Pixelify Sans draws its double acute (uni030B) mirrored, so it reads as a double grave. This takes the four letters
from Pixelify Sans and mirrors that mark in place. Its ß is also all but identical to its B, so ß gets a rounded top
left and a shorter middle bar. The five are saved as a tiny font that sits in front of Pixelify Sans in the CSS font
list.

It also joins "fi" into one glyph that reads as an A, so the basic Latin faces are saved again without ligatures.
A font list cannot fix that (canvas text has no ligature switch), so pixelFonts.css declares these copies as
Pixelify Sans itself, in place of the package's. Run from the repository root after `npm install` (needs `pip install fonttools brotli`):

    python3 tools/fonts/pixel_accents.py
"""

from fontTools import subset
from fontTools.pens.recordingPen import DecomposingRecordingPen
from fontTools.pens.transformPen import TransformPen
from fontTools.pens.ttGlyphPen import TTGlyphPen
from fontTools.pens.boundsPen import BoundsPen
from fontTools.ttLib import TTFont

SOURCE = "node_modules/@fontsource/pixelify-sans/files/pixelify-sans-{}-{}-normal.woff2"
TARGET = "src/ui/fonts/falu-pixel-accents-{}.woff"
LETTERS = "ŐőŰű"
SHARP_S = "ß"
FAMILY = "Falu Pixel Accents"
LATIN_TARGET = "src/ui/fonts/falu-pixel-latin-{}.woff"
LATIN_FAMILY = "Falu Pixel Latin"


def add_sharp_s(font, latin):
    """Copies ß from the basic Latin face, reshaped, into the face that holds the other letters."""
    name = latin.getBestCmap()[ord(SHARP_S)]
    points, ends, _ = latin["glyf"][name].getCoordinates(latin["glyf"])
    points = list(points)
    assert len(ends) == 1 and len(points) == 22, "the source font changed: check its ß"
    notch = points[3][1]  # the height where the right side steps in from the top
    stem, bar = points[-1][0], points[12][0]
    short_bar = (bar + points[11][0]) // 2
    points = [(short_bar if i in (12, 13) else x, y) for i, (x, y) in enumerate(points)]
    left, top = points[1]
    points[1:2] = [(left, notch), (stem, notch), (stem, top)]

    pen = TTGlyphPen(None)
    pen.moveTo(points[0])
    for point in points[1:]:
        pen.lineTo(point)
    pen.closePath()
    font.setGlyphOrder(font.getGlyphOrder() + [name])
    font["glyf"][name] = pen.glyph()
    font["glyf"][name].recalcBounds(font["glyf"])
    font["hmtx"][name] = (latin["hmtx"][name][0], font["glyf"][name].xMin)
    for table in font["cmap"].tables:
        if table.isUnicode():
            table.cmap[ord(SHARP_S)] = name


def save(font, family, target):
    for record in font["name"].names:
        if record.nameID in (1, 4):
            record.string = family
        elif record.nameID == 6:
            record.string = family.replace(" ", "")
    font.flavor = "woff"
    font.save(target)


def build_latin(weight):
    """The basic Latin face with all its layout features (kerning, accent placing) but the ligatures."""
    font = TTFont(SOURCE.format("latin", weight), recalcTimestamp=False)
    options = subset.Options(layout_features=["ccmp", "frac", "locl", "kern", "mark", "mkmk"], name_IDs=[0, 1, 2, 4, 6, 13, 14])
    subsetter = subset.Subsetter(options)
    subsetter.populate(unicodes=font.getBestCmap())
    subsetter.subset(font)
    save(font, LATIN_FAMILY, LATIN_TARGET.format(weight))


def build(weight):
    font = TTFont(SOURCE.format("latin-ext", weight), recalcTimestamp=False)
    glyphs = font.getGlyphSet()
    cmap = font.getBestCmap()
    fixed = {}
    for letter in LETTERS:
        name = cmap[ord(letter)]
        pen = TTGlyphPen(None)
        parts = font["glyf"][name].components
        assert any(part.glyphName == "uni030B" for part in parts), "the source font changed: check its accents"
        for part in parts:
            shape = DecomposingRecordingPen(glyphs)
            glyphs[part.glyphName].draw(shape)
            if part.glyphName == "uni030B":
                bounds = BoundsPen(glyphs)
                glyphs[part.glyphName].draw(bounds)
                left, _, right, _ = bounds.bounds
                # Mirror about the mark's own middle, so it stays centred over the letter.
                shape.replay(TransformPen(pen, (-1, 0, 0, 1, left + right + part.x, part.y)))
            else:
                shape.replay(TransformPen(pen, (1, 0, 0, 1, part.x, part.y)))
        fixed[name] = pen.glyph()
    for name, glyph in fixed.items():
        font["glyf"][name] = glyph
        glyph.recalcBounds(font["glyf"])
        font["hmtx"][name] = (font["hmtx"][name][0], glyph.xMin)

    add_sharp_s(font, TTFont(SOURCE.format("latin", weight)))

    options = subset.Options(layout_features=[], name_IDs=[0, 1, 2, 4, 6, 13, 14], hinting=False)
    subsetter = subset.Subsetter(options)
    subsetter.populate(text=LETTERS + SHARP_S)
    subsetter.subset(font)
    save(font, FAMILY, TARGET.format(weight))


if __name__ == "__main__":
    for w in (400, 600, 700):
        build(w)
        build_latin(w)
