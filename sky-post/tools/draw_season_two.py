#!/usr/bin/env python3
"""Draw the four postmarks of the second season with rsvg-convert.

    python3 sky-post/tools/draw_season_two.py                 # all four
    python3 sky-post/tools/draw_season_two.py mark-sea        # one or more by name
"""
import pathlib
import subprocess
import sys

ART = pathlib.Path(__file__).resolve().parent.parent / "art"

ROUGH = """<filter id="rough" x="-5%" y="-5%" width="110%" height="110%">
<feTurbulence type="fractalNoise" baseFrequency="0.045" numOctaves="3" seed="7" result="n"/>
<feDisplacementMap in="SourceGraphic" in2="n" scale="5"/></filter>"""


def svg(width, height, body, defs):
    return f'<svg xmlns="http://www.w3.org/2000/svg" width="{width}" height="{height}" viewBox="0 0 {width} {height}"><defs>{defs}</defs>{body}</svg>'


def path(d, fill="none", stroke="none", width=0):
    return f'<path d="{d}" fill="{fill}" stroke="{stroke}" stroke-width="{width}" stroke-linejoin="round" stroke-linecap="round"/>'


def disc(x, y, radius, fill="none", stroke="none", width=0):
    return f'<ellipse cx="{x}" cy="{y}" rx="{radius}" ry="{radius}" fill="{fill}" stroke="{stroke}" stroke-width="{width}"/>'


MARKS = {
    "mark-desert": ("#c2622a", lambda c: path("M-92 44 Q-44 -6 4 30 Q48 -14 96 44 Q50 72 0 74 Q-50 72 -92 44 Z", c) + disc(46, -58, 21, fill=c) + path("M-84 -34 Q-44 -92 4 -54 Q-10 -50 -18 -40 Q-34 -52 -46 -38 Q-62 -50 -84 -34 Z", c) + path("M-84 -34 L-40 14 M-18 -40 L-40 14 M4 -54 L-40 14", stroke=c, width=5)),
    "mark-forest": ("#3d7a3a", lambda c: path("M-96 6 Q-84 -84 0 -86 Q84 -84 96 6 Q0 34 -96 6 Z", c) + path("M-24 26 Q0 32 24 26 L34 86 Q0 96 -34 86 Z", c) + "".join(disc(x, y, r, fill="white") for x, y, r in ((-46, -26, 15), (8, -52, 13), (50, -16, 12), (0, -6, 9)))),
    "mark-sea": ("#1f7f95", lambda c: path("M0 -86 V70 M-34 -46 H34 M-78 22 Q-66 74 0 82 Q66 74 78 22", stroke=c, width=17) + disc(0, -76, 15, fill="white", stroke=c, width=11) + path("M-98 40 L-78 8 L-54 36 Z M98 40 L78 8 L54 36 Z", c)),
    "mark-moon": ("#6a4aa8", lambda c: path("M34 -88 A90 90 0 1 0 84 46 A74 74 0 0 1 34 -88 Z", c) + path("M58 -34 L66 -12 L88 -4 L66 4 L58 26 L50 4 L28 -4 L50 -12 Z", c)),
}


def mark(name):
    color, icon = MARKS[name]
    waves = "".join(path(f"M322 {y} C350 {y + 16} 380 {y + 8} 410 {y - 6} S 470 {y - 14} 496 {y}", stroke=color, width=13) for y in (206, 252, 298))
    rings = disc(169, 257, 153, stroke=color, width=14) + disc(169, 257, 134, stroke=color, width=8)
    # Worn like a stamp that has been used a lot. White shapes are holes in the ink.
    worn = """<filter id="worn"><feTurbulence type="fractalNoise" baseFrequency="0.09" numOctaves="2" seed="4"/><feColorMatrix values="0 0 0 0 1  0 0 0 0 1  0 0 0 0 1  -9 0 0 0 6.9"/><feComposite in2="SourceGraphic" operator="in"/></filter>"""
    everything = waves + rings + f'<g transform="translate(169 257) scale(1.08)">{icon(color)}</g>'
    white = everything.replace(f'"{color}"', '"#fff"').replace('fill="white"', 'fill="#000"')
    mask = f'<mask id="ink" maskUnits="userSpaceOnUse" x="0" y="0" width="512" height="512"><g filter="url(#rough)">{white}</g></mask><mask id="use" maskUnits="userSpaceOnUse" x="0" y="0" width="512" height="512"><rect width="512" height="512" fill="#fff" filter="url(#worn)"/></mask>'
    return svg(512, 512, f'<g mask="url(#use)"><rect width="512" height="512" fill="{color}" mask="url(#ink)"/></g>', ROUGH + worn + mask)


def main():
    for name in sys.argv[1:] or MARKS:
        if name not in MARKS:
            raise SystemExit(f"Unknown postmark {name}")
        subprocess.run(["rsvg-convert", "-o", ART / f"{name}.png"], input=mark(name).encode(), check=True)


if __name__ == "__main__":
    main()
