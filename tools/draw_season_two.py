#!/usr/bin/env python3
"""Draws the map of the journey of the second season, its postmarks and the pictures that hold the
place of a painting. Needs rsvg-convert.

    tools/draw_season_two.py [NAME...]     all of them, or only those, such as mark-sea
"""
import math
import pathlib
import subprocess
import sys

ART = pathlib.Path(__file__).resolve().parent.parent / "sky-post" / "art"
INK = "#2b2145"

ROUGH = """<filter id="rough" x="-5%" y="-5%" width="110%" height="110%">
<feTurbulence type="fractalNoise" baseFrequency="0.045" numOctaves="3" seed="7" result="n"/>
<feDisplacementMap in="SourceGraphic" in2="n" scale="{0}"/></filter>"""


def svg(width, height, body, defs=""):
    return f'<svg xmlns="http://www.w3.org/2000/svg" width="{width}" height="{height}" viewBox="0 0 {width} {height}"><defs>{defs}</defs>{body}</svg>'


def at(x, y, body, size=1.0, turn=0):
    return f'<g transform="translate({x} {y}) rotate({turn}) scale({size})">{body}</g>'


def path(d, fill="none", stroke=INK, width=5):
    return f'<path d="{d}" fill="{fill}" stroke="{stroke}" stroke-width="{width}" stroke-linejoin="round" stroke-linecap="round"/>'


def disc(x, y, rx, ry=None, fill="none", stroke=INK, width=5):
    return f'<ellipse cx="{x}" cy="{y}" rx="{rx}" ry="{ry or rx}" fill="{fill}" stroke="{stroke}" stroke-width="{width}"/>'


def box(x, y, w, h, fill, r=5, stroke=INK, width=5):
    return f'<rect x="{x}" y="{y}" width="{w}" height="{h}" rx="{r}" fill="{fill}" stroke="{stroke}" stroke-width="{width}"/>'


# Vignettes, about 300 wide around 0 0.

def desert():
    sun = disc(72, -92, 34, fill="#ffd05a")
    far = path("M-150 34 Q-96 -46 -34 -14 Q24 -72 88 -10 Q122 -34 150 34 Z", "#e98a4e")
    near = path("M-156 44 Q-84 -20 -6 34 Q58 -14 156 44 Q120 92 0 98 Q-120 92 -156 44 Z", "#f6b25f")
    shade = path("M-6 34 Q58 -14 156 44 Q120 90 26 96 Q56 60 -6 34 Z", "#dd7a47", width=4)
    kite = path("M-112 -118 Q-58 -168 2 -128 Q-24 -122 -34 -106 Q-58 -122 -72 -104 Q-92 -122 -112 -118 Z", "#2fa39a")
    strings = path("M-112 -118 L-58 -54 M-34 -106 L-58 -54 M2 -128 L-58 -54", width=3)
    clock = at(-58, -22, path("M-20 -28 H20 M-20 28 H20", width=8, stroke="#7a3f2a") + path("M-14 -26 H14 Q14 -8 3 0 Q14 8 14 26 H-14 Q-14 8 -3 0 Q-14 -8 -14 -26 Z", "#e8f6f4", width=4))
    cactus = at(96, 26, path("M0 34 V-34 M0 8 H-24 V-14 M0 -2 H22 V-22", stroke=INK, width=24) + path("M0 32 V-34 M0 8 H-24 V-14 M0 -2 H22 V-22", stroke="#4f9d62", width=14))
    return sun + far + kite + strings + near + shade + clock + cactus


def forest():
    ground = path("M-150 58 Q-80 30 0 40 Q90 28 150 58 Q110 98 0 104 Q-112 98 -150 58 Z", "#6aa84f")
    trunk = path("M16 58 Q34 -60 22 -150 H108 Q96 -60 124 62 Q70 44 16 58 Z", "#a8673f")
    bark = path("M46 -130 Q52 -60 42 20 M84 -138 Q78 -70 92 26", stroke="#74432c", width=5)
    door = path("M52 44 V6 Q70 -18 88 6 V46 Q70 40 52 44 Z", "#e8553f") + disc(80, 24, 3, fill="#ffd05a", width=2)
    window = disc(70, -52, 15, fill="#ffe08a") + path("M70 -67 V-37 M55 -52 H85", width=4)
    stem = path("M-84 62 Q-74 0 -80 -44 H-46 Q-52 6 -40 60 Q-62 52 -84 62 Z", "#fff1d6")
    cap = path("M-138 -36 Q-124 -122 -62 -122 Q-2 -120 10 -36 Q-62 -14 -138 -36 Z", "#e8553f")
    dots = disc(-92, -70, 15, 13, "#fff6e0", width=3) + disc(-42, -84, 13, 11, "#fff6e0", width=3) + disc(-32, -48, 10, 8, "#fff6e0", width=3) + disc(-116, -44, 8, 6, "#fff6e0", width=3)
    small = path("M-122 70 V40", stroke="#fff1d6", width=12) + path("M-142 44 Q-122 10 -102 44 Z", "#f2a13c", width=4)
    button = at(-4, 66, disc(0, 0, 24, 15, "#3aa6b0") + "".join(disc(x, y, 3, fill=INK, width=1) for x in (-7, 7) for y in (-4, 4)))
    return trunk + bark + door + window + ground + stem + cap + dots + small + button


def sea():
    water = path("M-146 -40 Q-150 70 0 104 Q150 70 146 -40 Q110 -62 74 -40 Q38 -62 0 -40 Q-38 -62 -74 -40 Q-110 -62 -146 -40 Z", "#2f86b8")
    deep = path("M-140 6 Q-120 74 0 104 Q120 74 140 6 Q60 30 0 14 Q-70 32 -140 6 Z", "#23659a", width=0, stroke="none")
    foam = path("M-146 -40 Q-110 -62 -74 -40 Q-38 -62 0 -40 Q38 -62 74 -40 Q110 -62 146 -40", stroke="#d8f3f5", width=9)
    house = box(-44, -16, 88, 74, "#f1dfb8") + path("M-58 -14 L0 -62 L58 -14 Z", "#d9614a") + path("M-14 58 V26 Q0 12 14 26 V58 Z", "#3b5f86") + at(0, -26, box(-14, -9, 28, 18, "#fff8e6", 2, width=3) + path("M-14 -9 L0 3 L14 -9", width=3))
    sand = path("M-116 56 Q-60 44 0 56 Q60 44 116 56 Q70 96 0 104 Q-72 96 -116 56 Z", "#e6c789")
    arms = "".join(path(d, stroke=INK, width=20) + path(d, stroke="#e07a9a", width=11) for d in ("M84 66 Q112 40 92 12 Q82 -4 96 -16", "M66 78 Q48 62 58 40 Q62 28 52 20"))
    head = path("M56 82 Q44 38 74 34 Q106 38 94 78 Q76 90 56 82 Z", "#e07a9a") + disc(68, 58, 5, fill="#fff", width=3) + disc(84, 58, 5, fill="#fff", width=3)
    bubbles = disc(-86, 14, 12, fill="#bfe6ee", width=4) + disc(-104, -14, 7, fill="#bfe6ee", width=3) + disc(-72, -18, 5, fill="#bfe6ee", width=3)
    return water + deep + foam + house + sand + arms + head + bubbles


def moon():
    glow = disc(0, -10, 146, 128, "#3a2f78")
    stars = "".join(at(x, y, path("M0 -9 L2.5 -2.5 L9 0 L2.5 2.5 L0 9 L-2.5 2.5 L-9 0 L-2.5 -2.5 Z", "#ffe9a8", "none", 0), s) for x, y, s in ((-92, -66, 1.2), (-30, -104, 0.9), (74, -86, 1.3), (108, -30, 0.8), (-112, -8, 0.8)))
    earth = disc(-58, -46, 27, fill="#4a9ad4", width=4) + path("M-76 -54 Q-64 -66 -52 -56 Q-56 -44 -70 -42 Z M-52 -34 Q-42 -42 -36 -34 Q-44 -24 -52 -34 Z", "#79b45c", width=0, stroke="none")
    ground = path("M-132 48 Q-70 6 0 22 Q80 4 132 48 Q86 112 0 118 Q-86 112 -132 48 Z", "#efe3cf")
    craters = disc(-66, 58, 21, 9, "#cdbca9", width=4) + disc(-6, 86, 26, 10, "#cdbca9", width=4) + disc(70, 78, 14, 6, "#cdbca9", width=3)
    lamp = path("M8 40 V-62 Q10 -84 34 -80", width=9) + path("M22 -74 H46 L42 -40 H26 Z", "#ffd05a", width=5)
    home = path("M46 48 Q44 2 78 0 Q112 2 112 48 Q80 58 46 48 Z", "#7f6fc4") + path("M68 50 V30 Q78 18 88 30 V51 Z", "#ffd05a", width=4) + path("M94 4 V-18 H106 V10", "#c65a4a", width=4)
    return glow + stars + earth + ground + craters + home + lamp


VIGNETTES = {"desert": desert, "forest": forest, "sea": sea, "moon": moon}
# The middle of each place, as in `CHARTS` of tale_pages.blood.
PLACES = {"desert": (0.170, 0.340), "forest": (0.390, 0.700), "sea": (0.640, 0.540), "moon": (0.800, 0.225)}


def paper(width, height, tint="#fbe9c4", seed=3):
    grain = f"""<filter id="grain" x="0" y="0" width="100%" height="100%"><feTurbulence type="fractalNoise" baseFrequency="0.012 0.02" numOctaves="5" seed="{seed}"/>
<feColorMatrix values="0 0 0 0 0.62  0 0 0 0 0.42  0 0 0 0 0.20  0.55 0 0 0 -0.16"/></filter>
<radialGradient id="edge" cx="0.5" cy="0.5" r="0.75"><stop offset="0.62" stop-color="#b98444" stop-opacity="0"/><stop offset="1" stop-color="#b98444" stop-opacity="0.34"/></radialGradient>"""
    whole = f'width="{width}" height="{height}"'
    return grain, f'<rect {whole} fill="{tint}"/><rect {whole} filter="url(#grain)"/><rect {whole} fill="url(#edge)"/>'


def swirl(x, y, size=1.0, flip=1):
    return f'<g transform="translate({x} {y}) scale({size * flip} {size})">' + path("M0 0 C40 -26 90 -20 128 -34 C160 -46 154 -72 132 -66 C118 -60 126 -44 138 -50 M18 14 C60 -4 96 4 132 -10", stroke="#c08a4a", width=4) + "</g>"


def journey():
    grain, sheet = paper(1800, 1200)
    lines = path("M60 1010 Q300 960 520 1040 T980 1060 M1180 1120 Q1420 1060 1740 1110 M900 90 Q1040 60 1180 100", stroke="#e2c08a", width=5)
    rose = at(130, 130, "".join(path("M0 0 L12 -22 L0 -84 L-12 -22 Z", "#c08a4a" if n % 2 == 0 else "#f3d6a0", "#8c5a2c", 3).replace("<path", f'<path transform="rotate({n * 45}) scale({1 if n % 2 == 0 else 0.62})"') for n in (1, 3, 5, 7, 0, 2, 4, 6)) + disc(0, 0, 9, fill="#f3d6a0", stroke="#8c5a2c", width=3))
    # A parcel instead of the clouds of the first map.
    parcel = at(1600, 1050, box(-70, -46, 140, 96, "#e3b071", 6, "#8c5a2c") + path("M0 -46 V50 M-70 0 H70 M0 -46 Q-34 -84 -40 -56 Q-34 -42 0 -46 Q34 -84 40 -56 Q34 -42 0 -46", stroke="#8c5a2c", width=5), 1.0, -7)
    places = "".join(at(PLACES[n][0] * 1800, PLACES[n][1] * 1200, draw(), 1.06) for n, draw in VIGNETTES.items())
    drawn = lines + rose + parcel + swirl(420, 160) + swirl(860, 300, 1.1) + swirl(130, 900, 0.9) + swirl(1700, 760, 0.9, -1) + swirl(620, 420, 0.8) + places
    return svg(1800, 1200, sheet + f'<g filter="url(#rough)">{drawn}</g>', grain + ROUGH.format(5))


MARKS = {
    "desert": ("#c2622a", lambda c: path("M-92 44 Q-44 -6 4 30 Q48 -14 96 44 Q50 72 0 74 Q-50 72 -92 44 Z", c, "none", 0) + disc(46, -58, 21, fill=c, stroke="none", width=0) + path("M-84 -34 Q-44 -92 4 -54 Q-10 -50 -18 -40 Q-34 -52 -46 -38 Q-62 -50 -84 -34 Z", c, "none", 0) + path("M-84 -34 L-40 14 M-18 -40 L-40 14 M4 -54 L-40 14", stroke=c, width=5)),
    "forest": ("#3d7a3a", lambda c: path("M-96 6 Q-84 -84 0 -86 Q84 -84 96 6 Q0 34 -96 6 Z", c, "none", 0) + path("M-24 26 Q0 32 24 26 L34 86 Q0 96 -34 86 Z", c, "none", 0) + "".join(disc(x, y, r, fill="white", stroke="none", width=0) for x, y, r in ((-46, -26, 15), (8, -52, 13), (50, -16, 12), (0, -6, 9)))),
    "sea": ("#1f7f95", lambda c: path("M0 -86 V70 M-34 -46 H34 M-78 22 Q-66 74 0 82 Q66 74 78 22", stroke=c, width=17) + disc(0, -76, 15, fill="white", stroke=c, width=11) + path("M-98 40 L-78 8 L-54 36 Z M98 40 L78 8 L54 36 Z", c, "none", 0)),
    "moon": ("#6a4aa8", lambda c: path("M34 -88 A90 90 0 1 0 84 46 A74 74 0 0 1 34 -88 Z", c, "none", 0) + path("M58 -34 L66 -12 L88 -4 L66 4 L58 26 L50 4 L28 -4 L50 -12 Z", c, "none", 0)),
}


def mark(name):
    color, icon = MARKS[name]
    waves = "".join(path(f"M322 {y} C350 {y + 16} 380 {y + 8} 410 {y - 6} S 470 {y - 14} 496 {y}", stroke=color, width=13) for y in (206, 252, 298))
    rings = disc(169, 257, 153, stroke=color, width=14) + disc(169, 257, 134, stroke=color, width=8)
    # Worn like a stamp that has been used a lot. White shapes are holes in the ink.
    worn = """<filter id="worn"><feTurbulence type="fractalNoise" baseFrequency="0.09" numOctaves="2" seed="4"/><feColorMatrix values="0 0 0 0 1  0 0 0 0 1  0 0 0 0 1  -9 0 0 0 6.9"/><feComposite in2="SourceGraphic" operator="in"/></filter>"""
    everything = waves + rings + at(169, 257, icon(color), 1.08)
    white = everything.replace(f'"{color}"', '"#fff"').replace('fill="white"', 'fill="#000"')
    mask = f'<mask id="ink" maskUnits="userSpaceOnUse" x="0" y="0" width="512" height="512"><g filter="url(#rough)">{white}</g></mask><mask id="use" maskUnits="userSpaceOnUse" x="0" y="0" width="512" height="512"><rect width="512" height="512" fill="#fff" filter="url(#worn)"/></mask>'
    return svg(512, 512, f'<g mask="url(#use)"><rect width="512" height="512" fill="{color}" mask="url(#ink)"/></g>', ROUGH.format(5) + worn + mask)


def twine(d):
    return path(d, stroke=INK, width=17) + path(d, stroke="#e9d3a0", width=10)


def bow(x, y):
    loops = "M0 0 Q-90 -96 -104 -24 Q-92 24 0 0 Q90 -96 104 -24 Q92 24 0 0 M0 0 Q-28 54 -66 84 M0 0 Q28 54 66 84"
    return at(x, y, twine(loops) + disc(0, 0, 17, 14, "#e9d3a0"))


def wrapped(picture, sky):
    """Kraft paper and twine around a big stamp. It holds the place of a painting."""
    grain, sheet = paper(1536, 1024, "#dba766", 11)
    folds = path("M0 210 L150 330 L150 700 L0 830 M1536 210 L1386 330 L1386 700 L1536 830", stroke="#b98348", width=5)
    teeth = "".join(disc(x, y, 15, fill="#dba766", stroke="none", width=0) for x in range(368, 1169, 40) for y in (192, 832)) + "".join(disc(x, y, 15, fill="#dba766", stroke="none", width=0) for y in range(192, 833, 40) for x in (368, 1168))
    stamp = f'<rect x="374" y="200" width="800" height="640" fill="#8a5a2e" opacity="0.35"/>' + f'<rect x="368" y="192" width="800" height="640" fill="#fff8e8"/>' + teeth + box(420, 244, 696, 536, sky, 6)
    strings = twine("M0 100 H1536") + twine("M232 0 V1024") + bow(232, 100)
    return svg(1536, 1024, sheet + f'<g filter="url(#rough)">{folds}{stamp}{picture}{strings}</g>', grain + ROUGH.format(6))


def heap():
    """The mountain of parcels before the post office."""
    colors = ("#e3b071", "#d39a5a", "#efc98f", "#c98a4e")
    out = ""
    for row in range(5):
        count = 6 - row
        for n in range(count):
            wide, tall = 100, 76
            x, y = 768 + (n - (count - 1) / 2) * (wide + 3) - wide / 2, 726 - (row + 1) * tall
            tie = "#d9614a" if (n * 3 + row) % 4 == 0 else "#8c5a2c"
            out += box(x, y, wide, tall, colors[(n * 7 + row * 3) % 4]) + path(f"M{x + wide * 0.4} {y + 3} V{y + tall - 3} M{x + 3} {y + tall * 0.45} H{x + wide - 3}", stroke=tie, width=4) + box(x + wide * 0.58, y + tall * 0.58, 26, 16, "#fff8e8", 1, width=2)
    sun = disc(768, 520, 236, fill="#ffd98f", stroke="none", width=0)
    ground = path("M423 720 Q600 696 768 706 Q960 694 1113 720 V777 H423 Z", "#7fb457")
    return sun + ground + out


def four_cups():
    """Two pairs of cups on a table by a window, with the moon in it."""
    window = box(610, 270, 316, 262, "#2b2a66", 8) + disc(836, 346, 40, fill="#fff0c4") + path("M768 270 V532 M610 400 H926", stroke="#8a4f30", width=14)
    table = path("M423 640 H1113 V777 H423 Z", "#b8703f") + path("M423 690 H1113", stroke="#8a4f30", width=5)
    cups = ""
    for x, color in ((520, "#d9614a"), (672, "#2f8f9c"), (864, "#d9614a"), (1016, "#2f8f9c")):
        steam = path(f"M{x - 12} 520 Q{x - 32} 492 {x - 12} 466 T{x - 12} 414 M{x + 16} 524 Q{x + 36} 498 {x + 16} 474 T{x + 16} 430", stroke="#fff8e8", width=7)
        cups += steam + path(f"M{x + 44} 572 H{x + 66} Q{x + 84} 604 {x + 36} 628", width=12) + path(f"M{x - 50} 552 H{x + 50} Q{x + 50} 650 {x + 26} 660 H{x - 26} Q{x - 50} 650 {x - 50} 552 Z", color) + disc(x, 552, 50, 10, "#5a3524", width=4)
    return window + table + cups


CARDS = {
    "parcels": lambda: wrapped(heap(), "#f7b98a"),
    "forest": lambda: wrapped(at(768, 536, forest(), 2.0), "#cfe8b6"),
    "sea": lambda: wrapped(at(768, 500, sea(), 2.0), "#bfe3ea"),
    "moon": lambda: wrapped(at(768, 512, moon(), 1.9), "#8f80cf"),
    "gift": lambda: wrapped(four_cups(), "#e8b277"),
}


def main():
    drawings = {"story-map-2": journey}
    drawings.update({f"mark-{n}": (lambda n=n: mark(n)) for n in MARKS})
    drawings.update({f"story-{n}": draw for n, draw in CARDS.items()})
    for name in sys.argv[1:] or drawings:
        subprocess.run(["rsvg-convert", "-o", ART / f"{name}.png"], input=drawings[name]().encode(), check=True)


main()
