#!/usr/bin/env python3
"""Draw the pictures that the maps of the third season share with rsvg-convert.

    python3 sky-post/tools/draw_season_three.py                 # all of them
    python3 sky-post/tools/draw_season_three.py story-board     # one or more by name

The board, the notice, the knock at the door, the map of the journey and the four postmarks belong to
the season. The postcard of each map is only a first one, which its map may replace.
"""
import math
import random
import subprocess
import sys

import draw_season_two
from draw_season_two import ART, disc, path, svg

INK = "#2a1c3f"
CREAM = "#fbeccb"
RED = "#c8352f"
GOLD = "#f2b03a"
WOOD = "#7a4527"
DEFS = """
<linearGradient id="dusk" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#5a3d9a"/><stop offset=".45" stop-color="#b56bb8"/><stop offset=".75" stop-color="#ffb067"/><stop offset="1" stop-color="#8f6fd0"/></linearGradient>
<linearGradient id="night" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#171a45"/><stop offset="1" stop-color="#6a3f92"/></linearGradient>
<linearGradient id="room" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#2b1a35"/><stop offset="1" stop-color="#5b3030"/></linearGradient>
<linearGradient id="floor" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#c5733a"/><stop offset="1" stop-color="#4a2636"/></linearGradient>
<linearGradient id="cork" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#e2a767"/><stop offset="1" stop-color="#b8743f"/></linearGradient>
<linearGradient id="note" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#fff6dd"/><stop offset="1" stop-color="#f1d9a6"/></linearGradient>
<linearGradient id="lava" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#ffe27a"/><stop offset=".5" stop-color="#ff8a2b"/><stop offset="1" stop-color="#d9331f"/></linearGradient>
<linearGradient id="rock" x1="0" y1="0" x2="1" y2="0"><stop offset="0" stop-color="#8d5a6a"/><stop offset="1" stop-color="#472a4c"/></linearGradient>
<linearGradient id="gem" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#d8fbff"/><stop offset=".5" stop-color="#5fc9ee"/><stop offset="1" stop-color="#5a4bd0"/></linearGradient>
<linearGradient id="brass" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#ffe08a"/><stop offset="1" stop-color="#b9702a"/></linearGradient>
<radialGradient id="glow"><stop offset="0" stop-color="#ffe9a8" stop-opacity=".95"/><stop offset=".4" stop-color="#ffc563" stop-opacity=".45"/><stop offset="1" stop-color="#ffb347" stop-opacity="0"/></radialGradient>
<radialGradient id="edge" cx=".5" cy=".5" r=".75"><stop offset=".55" stop-color="#1d0f33" stop-opacity="0"/><stop offset="1" stop-color="#1d0f33" stop-opacity=".62"/></radialGradient>
<filter id="drop" x="-20%" y="-20%" width="140%" height="150%"><feDropShadow dx="6" dy="12" stdDeviation="9" flood-color="#1d0f33" flood-opacity=".55"/></filter>
<filter id="grain" x="0" y="0" width="100%" height="100%"><feTurbulence type="fractalNoise" baseFrequency=".75 .9" numOctaves="2" seed="3"/><feColorMatrix values="0 0 0 0 .5  0 0 0 0 .4  0 0 0 0 .45  .9 0 0 0 -.28"/></filter>
<filter id="fibre" x="0" y="0" width="100%" height="100%"><feTurbulence type="fractalNoise" baseFrequency=".012 .02" numOctaves="4" seed="9"/><feColorMatrix values="0 0 0 0 .62  0 0 0 0 .42  0 0 0 0 .2  .55 0 0 0 -.2"/></filter>
"""


def rect(x, y, w, h, fill="none", stroke="none", width=0, radius=0):
    return f'<rect x="{x}" y="{y}" width="{w}" height="{h}" rx="{radius}" fill="{fill}" stroke="{stroke}" stroke-width="{width}" stroke-linejoin="round"/>'


def at(x, y, body, scale=1.0, turn=0.0, extra=""):
    return f'<g transform="translate({x} {y}) rotate({turn}) scale({scale})" {extra}>{body}</g>'


def inked(d, fill, width=5):
    return path(d, fill=fill, stroke=INK, width=width)


# Each motif fits in 200 by 200 around the origin.

def tent():
    out = inked("M-92 78 L-78 4 Q0 -22 78 4 L92 78 Z", RED)
    for a, b, c, d in ((-62, -36, -52, -31), (-13, 13, -11, 11), (36, 62, 31, 52)):
        out += path(f"M{a} 78 L{c} -4 L{d} -4 L{b} 78 Z", fill=CREAM)
    out += inked("M-86 8 Q-40 -20 0 -92 Q40 -20 86 8 Q0 -14 -86 8 Z", "#dc4a3a")
    out += path("M-28 -8 Q-10 -40 0 -92 Q10 -40 28 -8 Q0 -13 -28 -8 Z", fill=CREAM)
    for n in range(8):
        x = -84 + n * 21
        out += inked(f"M{x} 4 Q{x + 10.5} 26 {x + 21} 4 Z", GOLD if n % 2 else CREAM, 3)
    out += inked("M-20 78 Q-16 34 0 26 Q16 34 20 78 Z", "#3a1d4a", 4) + path("M0 34 L-10 78 L10 78 Z", fill="#ffd77a")
    out += path("M0 -92 V-112", stroke=INK, width=5) + inked("M0 -112 L30 -104 L0 -95 Z", "#2f8fb0", 3)
    return out


def tubes():
    out = path("M-70 80 V-20 Q-70 -58 -30 -58 H30 Q70 -58 70 -20 V80", stroke=INK, width=44)
    out += path("M-70 80 V-20 Q-70 -58 -30 -58 H30 Q70 -58 70 -20 V80", stroke="url(#brass)", width=33)
    out += path("M-78 80 V-20 Q-76 -66 -30 -66 H20", stroke="#fff3c4", width=5)
    for x, y in ((-70, 20), (70, 20), (0, -58)):
        out += rect(x - 26, y - 9, 52, 18, "#2f8fb0", INK, 4, 5) if y > 0 else rect(x - 9, y - 26, 18, 52, "#2f8fb0", INK, 4, 5)
    letter = rect(-34, -23, 68, 46, CREAM, INK, 4, 4) + path("M-34 -20 L0 8 L34 -20", stroke=INK, width=4) + disc(0, 6, 8, RED)
    return out + at(0, 30, letter, 1.05, -9) + at(-6, 84, letter, 0.7, 7)


def gems():
    out = inked("M-96 80 Q-80 40 -40 52 Q0 34 44 50 Q84 42 96 80 Z", "#4a3566")
    for d, face in (("M-62 62 L-78 0 L-58 -34 L-36 4 L-34 60 Z", "M-58 -34 L-56 8 L-36 4"), ("M-24 60 L-36 -44 L0 -96 L34 -40 L26 60 Z", "M0 -96 L2 -30 L34 -40 M2 -30 L-36 -44 M2 -30 L0 60"), ("M36 60 L42 -4 L66 -28 L84 8 L70 62 Z", "M66 -28 L62 10 L84 8 M62 10 L42 -4")):
        out += inked(d, "url(#gem)") + path(face, stroke="#f2ffff", width=3)
    return out + at(-8, 70, disc(0, 0, 60, "url(#glow)") + rect(-11, -16, 22, 30, "#ffe9a8", INK, 4, 4) + path("M-8 -16 Q0 -36 8 -16", stroke=INK, width=4))


def cone():
    out = disc(0, -70, 70, "url(#glow)")
    out += path("M-20 -60 Q-60 -100 -26 -112 Q-14 -132 10 -118 Q44 -124 40 -96 Q54 -74 18 -60 Z", fill="#e9c6c0", stroke=INK, width=4)
    out += inked("M-98 80 Q-52 30 -28 -52 Q0 -42 28 -52 Q52 30 98 80 Z", "url(#rock)")
    out += path("M-28 -52 Q0 -42 28 -52 L36 -26 Q26 -12 20 -28 Q16 24 4 24 Q-4 20 -6 -20 Q-16 14 -26 -4 Q-30 -20 -36 -26 Z", fill="url(#lava)", stroke=INK, width=4)
    return out + inked("M-60 80 Q-56 56 -34 62 Q-24 50 -10 80 Z", "#5fae5c", 4) + inked("M22 80 Q32 54 50 64 Q66 56 74 80 Z", "#4d9a55", 4)


MOTIFS = {"circus": tent, "sorting": tubes, "mine": gems, "volcano": cone}
SKIES = {"circus": "url(#night)", "sorting": "url(#room)", "mine": "#241b4a", "volcano": "url(#dusk)"}
COLORS = {"circus": "#b8323c", "sorting": "#2a6fa8", "mine": "#5a48b4", "volcano": "#c2531f"}


def card(body):
    whole = rect(0, 0, 1536, 1024, fill="#fff", radius=0)
    return svg(1536, 1024, whole + body + rect(0, 0, 1536, 1024, "url(#edge)") + '<rect width="1536" height="1024" filter="url(#grain)" opacity=".5"/>', DEFS)


def clouds(y, tone, seed):
    d = f"M-40 1064 V{y}"
    x = -40
    while x < 1600:
        wide = 90 + (seed * 37 + x * 13) % 90
        d += f" Q{x + wide / 2:.0f} {y - 40 - (x * 7 + seed * 19) % 50:.0f} {x + wide:.0f} {y + (x * 3 + seed) % 24:.0f}"
        x += wide
    return path(d + " V1064 Z", fill=tone)


def boards(y, height):
    out = rect(0, y, 1536, height, "url(#floor)")
    for n in range(-9, 26):
        out += path(f"M{768 + (n - 8) * 70} {y} L{768 + (n - 8) * 190} {y + height}", stroke="#3a1b2c", width=4)
    return out


def coil(turns=5, size=100):
    out = ""
    for n in range(turns):
        r = size - n * size * 0.15
        out += disc(0, 0, r, stroke=INK, width=size * 0.16) + disc(0, 0, r, stroke="#5cb8ea", width=size * 0.115)
        out += f'<circle r="{r}" fill="none" stroke="#c9efff" stroke-width="{size * 0.045}" stroke-dasharray="{size * 0.07} {size * 0.12}"/>'
    return out


def pin(x, y, color=RED):
    return disc(x + 4, y + 7, 13, "#1d0f3355") + disc(x, y, 13, color, INK, 4) + disc(x - 4, y - 4, 4, "#fff")


def pair(rope="#5cb8ea"):
    """Two carriers seen from behind, as on a sign: one short and one tall, with a rope between them."""
    out = path("M-34 8 Q0 44 32 2", stroke=INK, width=12) + path("M-34 8 Q0 44 32 2", stroke=rope, width=7)
    for x, tall, coat in ((-44, 0, "#d04a45"), (42, 18, "#2b6d8e")):
        out += inked(f"M{x - 22} 58 L{x - 17} {-14 - tall} Q{x} {-30 - tall} {x + 17} {-14 - tall} L{x + 22} 58 Z", coat, 5)
        out += disc(x, -38 - tall, 19, "#f0b98a", INK, 5) + inked(f"M{x - 25} {-42 - tall} Q{x} {-78 - tall} {x + 25} {-42 - tall} Q{x} {-52 - tall} {x - 25} {-42 - tall} Z", "#2b2f66", 5)
        out += path(f"M{x - 9} 60 V84 M{x + 9} 60 V84", stroke=INK, width=13)
    return out


def note(body, wide=250, tall=310, lines=3):
    out = rect(-wide / 2, -tall / 2, wide, tall, "url(#note)", INK, 5, 6)
    out += rect(-wide * 0.38, -tall * 0.42, wide * 0.76, tall * 0.085, RED, radius=5)
    out += at(0, -tall * 0.02, body, wide / 310)
    for n in range(lines):
        out += path(f"M{-wide * 0.36} {tall * 0.31 + n * 17} H{wide * (0.36 if n < lines - 1 else 0.08)}", stroke="#8a6a52", width=6)
    return f'<g filter="url(#drop)">{out}</g>' + pin(0, -tall / 2 + 12)


def cork(holes=()):
    out = rect(0, 0, 1536, 1024, "#40243a")
    for n in range(9):
        out += path(f"M{n * 192} 0 V1024", stroke="#2b1630", width=7) + path(f"M{n * 192 + 8} 0 V1024", stroke="#5a3447", width=3)
    out += f'<g filter="url(#drop)">{rect(150, 120, 1236, 780, WOOD, INK, 8, 22)}</g>' + rect(166, 136, 1204, 748, "none", "#b9713f", 6, 14)
    out += rect(200, 170, 1136, 680, "url(#cork)", INK, 7, 8)
    chance = random.Random(5)
    for n in range(420):
        x, y = chance.uniform(212, 1324), chance.uniform(182, 838)
        out += disc(x, y, 2 + n % 3, "#8a4f2c" if n % 2 else "#f3c98c")
    return out + "".join(disc(x, y, 5, INK) for x, y in holes)


def lamp(x, y):
    return disc(x, y + 20, 560, "url(#glow)") + path(f"M{x} -10 V{y - 40}", stroke=INK, width=10) + inked(f"M{x - 62} {y} Q{x - 50} {y - 52} {x} {y - 52} Q{x + 50} {y - 52} {x + 62} {y} Z", "url(#brass)", 6) + disc(x, y + 8, 22, "#fff4c8", INK, 4)


PLACES = [(410, 385, -5), (1130, 370, 4), (600, 640, 4), (945, 655, -4)]


def board():
    out = cork()
    for (x, y, turn), name in zip(PLACES, MOTIFS):
        out += at(x, y, note(MOTIFS[name](), 270, 330), 1.0, turn)
    return card(out + lamp(768, 62))


def wanted():
    out = cork([(x, y - 150) for x, y, _ in PLACES])
    out += at(650, 505, note(pair(), 420, 520, 3), 1.0, -3)
    out += path("M1090 330 V372 Q1090 398 1116 390", stroke=INK, width=20) + path("M1090 330 V372 Q1090 398 1116 390", stroke="#d9a04a", width=11)
    out += at(1090, 520, coil(5, 145), 1.0, 0, 'filter="url(#drop)"') + inked("M1180 610 q50 60 12 118 q-26 10 -34 -8 q34 -44 -6 -96 Z", "#5cb8ea", 6)
    return card(out + lamp(768, 62))


def knock():
    out = rect(0, 0, 1536, 1024, "url(#room)") + boards(780, 250)
    door = "M480 790 V400 Q480 150 768 150 Q1056 150 1056 400 V790 Z"
    out += f'<clipPath id="door"><path d="{door}"/></clipPath><g clip-path="url(#door)">' + rect(470, 140, 600, 660, "url(#dusk)")
    out += disc(850, 560, 330, "url(#glow)") + disc(850, 560, 56, "#fff0b0") + clouds(640, "#c58ad6", 3) + clouds(710, "#8f66c4", 8) + rect(470, 772, 600, 40, "#5a3447") + "</g>"
    for side in (-1, 1):
        x = 768 + side * 288
        leaf = f"M{x} 790 V330 Q{x + side * 80} 250 {x + side * 170} 246 V850 Z"
        out += inked(leaf, "#3f8a8c", 8) + inked(f"M{x + side * 34} 520 V366 Q{x + side * 80} 306 {x + side * 138} 300 V520 Z", "#c98bd0", 6) + path(f"M{x + side * 86} 312 V520 M{x + side * 34} 430 H{x + side * 138}", stroke=INK, width=6)
        out += disc(x + side * 30, 610, 14, "url(#brass)", INK, 5)
    out += path(door, stroke=INK, width=48) + path(door, stroke="#a9714d", width=34)
    for n in range(13):
        a = math.pi * n / 12
        out += path(f"M{768 - 272 * math.cos(a):.0f} {400 - 236 * math.sin(a):.0f} L{768 - 306 * math.cos(a):.0f} {400 - 268 * math.sin(a):.0f}", stroke=INK, width=5)
    out += path("M640 800 L330 1024 H760 L745 800 Z", fill="#1d0f33").replace("/>", ' opacity=".5"/>') + path("M790 800 L830 1024 H1290 L910 800 Z", fill="#1d0f33").replace("/>", ' opacity=".5"/>')
    child = lambda coat, cap, scarf: (inked("M-46 118 L-36 4 Q0 -26 36 4 L46 118 Z", coat, 7) + inked("M-27 118 V172 Q-27 182 -46 182 M27 118 V172 Q27 182 46 182", "none", 24)
        + disc(0, -44, 42, "#f0b98a", INK, 7) + cap + inked("M-34 -8 Q0 14 34 -8 L36 12 Q0 32 -36 12 Z", scarf, 6)
        + disc(-14, -40, 5, INK) + disc(15, -40, 5, INK) + path("M-11 -23 Q1 -12 13 -23", stroke=INK, width=5))
    curls = "".join(disc(x, y, 17, "#8a3f22", INK, 6) for x, y in ((-36, -58), (-20, -80), (4, -88), (27, -78), (39, -56)))
    beanie = inked("M-46 -52 Q-42 -102 0 -102 Q42 -102 46 -52 Q0 -66 -46 -52 Z", "#4f9d63", 7) + disc(0, -106, 13, CREAM, INK, 6)
    out += path("M690 700 Q768 772 850 690", stroke=INK, width=17) + path("M690 700 Q768 772 850 690", stroke=GOLD, width=10)
    out += at(688, 640, child("#d8a13a", curls, "#c8352f"), 0.88) + at(856, 616, child("#6a55b8", beanie, GOLD), 1.02)
    out += at(1330, 700, path("M-130 90 V230 M130 90 V230", stroke=INK, width=30) + rect(-170, 60, 340, 40, WOOD, INK, 7, 6) + at(0, -10, coil(4, 78), 1.0) )
    return card(out)


def postcard(name):
    out = rect(0, 0, 1536, 1024, SKIES[name])
    for n in range(60):
        out += disc((n * 311) % 1536, (n * 197) % 620, 2 + n % 3, "#fff4cf")
    out += disc(768, 520, 620, "url(#glow)") + clouds(760, "#7a57b0", 5) + at(768, 540, MOTIFS[name](), 3.3) + clouds(880, "#4d3588", 11)
    return card(out)


BLOB = "M-128 6 Q-146 -34 -106 -52 Q-96 -92 -46 -84 Q-14 -112 26 -92 Q74 -104 92 -66 Q140 -56 130 -12 Q150 28 108 52 Q92 92 44 84 Q4 108 -34 88 Q-84 98 -100 58 Q-140 48 -128 6 Z"
# In the order of the way, like `sky_post.pages.CHARTS`.
CHART = {"circus": (0.190, 0.690), "sorting": (0.385, 0.300), "mine": (0.620, 0.740), "volcano": (0.850, 0.270)}


def journey():
    pen = dict(stroke="#c79a62", width=4)
    out = rect(0, 0, 1800, 1200, "#f8e6c0") + '<rect width="1800" height="1200" filter="url(#fibre)"/>'
    star = "".join(path(f"M0 {-r} L{r * 0.13:.0f} {-r * 0.13:.0f} L0 0 L{-r * 0.13:.0f} {-r * 0.13:.0f} Z", fill="#e3c08c", **pen).replace("<path", f'<path transform="rotate({a})"') for a, r in ((45, 48), (135, 48), (225, 48), (315, 48), (0, 78), (90, 78), (180, 78), (270, 78)))
    out += at(150, 150, star)
    for x, y, s in ((1010, 90, 1.0), (120, 1010, 0.9), (1400, 1110, 1.1)):
        out += at(x, y, path("M-110 30 H110 M-84 30 Q-96 -4 -56 -4 Q-44 -46 0 -34 Q34 -52 48 -8 Q92 -14 86 30", **pen), s)
    for x, y in ((560, 90), (820, 640), (330, 560), (1180, 560)):
        out += path(f"M{x} {y} q60 -34 120 -4 t120 -8 M{x + 40} {y + 30} q50 -24 100 -4 t90 -6", stroke="#fff6e0", width=7)
    # The board the notices came from.
    out += at(1660, 1010, rect(-70, -52, 140, 104, "none", "#c79a62", 5, 6) + "".join(rect(x, y, 34, 40, "#f3d9a8", "#c79a62", 4, 2) for x, y in ((-52, -36), (-8, -40), (-30, 4), (22, -4))))
    for name, (x, y) in CHART.items():
        clip = f'<clipPath id="blob-{name}"><path d="{BLOB}"/></clipPath>'
        inside = rect(-160, -120, 320, 240, SKIES[name]) + disc(0, 0, 130, "url(#glow)") + path("M-160 62 Q-60 40 0 60 Q80 44 160 62 V130 H-160 Z", fill="#6a4a9a") + at(0, 4, MOTIFS[name](), 0.82)
        out += at(x * 1800, y * 1200, clip + f'<g clip-path="url(#blob-{name})">{inside}</g>' + path(BLOB, stroke=INK, width=6), 1.12)
    return svg(1800, 1200, out, DEFS)


ICONS = {
    "circus": lambda c: path("M-92 78 L-78 6 Q0 -18 78 6 L92 78 Z M-86 -4 Q-34 -28 0 -92 Q34 -28 86 -4 Q0 -28 -86 -4 Z", c) + path("M-40 78 L-34 4 H-12 L-14 78 Z M14 78 L12 4 H34 L40 78 Z", "white") + path("M0 -88 V-112", stroke=c, width=8),
    "sorting": lambda c: path("M-84 -52 H84 V56 H-84 Z", c) + path("M-78 -46 L0 18 L78 -46", stroke="#000", width=13) + path("M-96 84 H96", stroke=c, width=12) + "".join(disc(x, 84, 13, fill=c) for x in (-66, -22, 22, 66)),
    "mine": lambda c: path("M-46 -88 H46 L92 -30 L0 92 L-92 -30 Z", c) + path("M-92 -30 H92 M-46 -88 L-24 -30 L0 92 L24 -30 L46 -88 M-24 -30 L0 -88 L24 -30", stroke="#000", width=9),
    "volcano": lambda c: path("M-98 82 Q-48 30 -30 -30 L-14 -16 L0 -32 L14 -16 L30 -30 Q48 30 98 82 Z", c) + path("M0 -46 V-88 M-30 -52 L-54 -84 M30 -52 L54 -84", stroke=c, width=15) + path("M-12 0 Q-4 36 -20 60 M14 4 Q22 30 14 48", stroke="#000", width=10),
}


def mark(name):
    draw_season_two.MARKS["mark-" + name] = (COLORS[name], ICONS[name])
    return draw_season_two.mark("mark-" + name)


PICTURES = {
    "story-board": board, "story-wanted": wanted, "story-knock": knock, "story-map-3": journey,
    **{"story-" + name: (lambda name=name: postcard(name)) for name in MOTIFS},
    **{"mark-" + name: (lambda name=name: mark(name)) for name in MOTIFS},
}


def main():
    for name in sys.argv[1:] or PICTURES:
        if name not in PICTURES:
            raise SystemExit(f"Unknown picture {name}")
        subprocess.run(["rsvg-convert", "-o", ART / f"{name}.png"], input=PICTURES[name]().encode(), check=True)


if __name__ == "__main__":
    main()
