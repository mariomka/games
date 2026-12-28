#!/usr/bin/env python3
"""Letter the English logo like the Spanish painting, whose envelope and stars it borrows, with rsvg-convert.

    python3 sky-post/tools/draw_title.py
"""
import base64
import pathlib
import subprocess

ART = pathlib.Path(__file__).resolve().parent.parent / "art"
WIDTH, HEIGHT = 1920, 800
INK, CREAM, GOLD, TEAL = "#1f1e33", "#fdeccb", "#fdbe2c", "#04848a"
PEN = 50

# The middle of each stroke of the brush, from the baseline up.
LETTERS = {
    "S": "M232 -262 C222 -352 62 -366 52 -262 C44 -166 238 -178 226 -76 C214 22 24 26 -4 -78",
    "k": "M34 -344 C26 -230 16 -110 4 0 M18 -92 C62 -208 164 -212 150 -146 C140 -104 74 -92 34 -96 C104 -96 92 6 150 0 C176 -4 190 -22 200 -44",
    "y": "M14 -172 C-6 -70 0 2 58 0 C116 -4 142 -92 152 -176 M152 -176 C146 -60 140 30 112 92 C84 150 0 148 -12 84",
    "P": "M78 -318 C66 -210 50 -100 28 4 M-22 -238 C-10 -372 282 -396 272 -248 C264 -140 146 -112 78 -136",
    "o": "M84 -172 C10 -172 -12 -2 68 0 C150 0 164 -172 84 -172 Z",
    "s": "M136 -140 C124 -190 34 -188 38 -128 C42 -84 138 -92 130 -42 C120 14 20 12 2 -36",
    "t": "M62 -286 C52 -190 38 -110 40 -54 C44 14 116 10 140 -46 M-12 -178 C40 -178 90 -184 136 -194",
}


def word(text, x, y, size, gaps):
    out = ""
    across = 0
    for letter, gap in zip(text, gaps):
        out += f'<path d="{LETTERS[letter]}" transform="translate({across} 0)"/>'
        across += gap
    return f'<g transform="translate({x} {y}) rotate(-7) scale({size}) skewX(-10)">{out}</g>'


def layer(shapes, color, width, across=0, down=0):
    # The pen is held at an angle, so strokes across it come out thicker.
    nib = "".join(f'<g transform="translate({a} {-a * 0.6})">{shapes}</g>' for a in (-11, -5, 0, 5, 11))
    return f'<g fill="none" stroke="{color}" stroke-width="{width}" stroke-linecap="round" stroke-linejoin="round" transform="translate({across} {down})">{nib}</g>'


def deep(shapes, color, width, length):
    return "".join(layer(shapes, color, width, n * 0.85, n) for n in range(0, length + 1, 4))


def swash(d, color, width):
    return f'<path d="{d}" fill="none" stroke="{color}" stroke-width="{width}" stroke-linecap="round" stroke-linejoin="round"/>'


painting = base64.b64encode((ART / "title-logo.png").read_bytes()).decode()
words = word("Sky", 116, 476, 0.95, (292, 232, 0)) + word("Post", 806, 648, 0.85, (318, 206, 188, 0))
tail = "M1692 462 C1672 640 1480 706 1240 728 C900 760 620 700 400 706 C310 710 250 726 196 762"
borrowed = (
    '<clipPath id="kept"><path d="M1296 0 H1920 V470 H1545 V385 L1492 262 L1440 268 L1300 190 Z"/>'
    '<path d="M95 640 H176 L198 712 L170 790 H95 Z"/></clipPath>'
)
picture = (
    f'<svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink" width="{WIDTH}" height="{HEIGHT}" viewBox="0 0 {WIDTH} {HEIGHT}"><defs>{borrowed}</defs>'
    + swash(tail, INK, 66)
    + deep(words, INK, PEN + 74, 28) + deep(words, TEAL, PEN + 34, 28) + layer(words, INK, PEN + 36)
    + layer(words, GOLD, PEN) + layer(words, CREAM, PEN - 12, 3, -5)
    + f'<image xlink:href="data:image/png;base64,{painting}" width="{WIDTH}" height="{HEIGHT}" clip-path="url(#kept)"/>'
    + swash(tail, GOLD, 20)
    + "</svg>"
)
subprocess.run(["rsvg-convert", "--unlimited", "-o", ART / "title-logo-en.png"], input=picture.encode(), check=True)
