#!/usr/bin/env python3
"""Draw what people can play with, for the page that asks who plays, its icon and that of the languages, with rsvg-convert.

    python3 sky-post/tools/draw_devices.py

The button that jumps is amber on all of them. Joy-Con lie on their side, as they are held.
"""
import pathlib
import subprocess

ART = pathlib.Path(__file__).resolve().parent.parent / "art"
WIDTH, HEIGHT = 480, 288
INK, BODY, SHADE, SHINE, DARK, JUMP, JUMP_SHADE = "#2b2145", "#fbf3df", "#dccdb0", "#ffffff", "#544a78", "#ffd15c", "#e3a634"


def path(d, fill="none", stroke=INK, width=9):
    return f'<path d="{d}" fill="{fill}" stroke="{stroke}" stroke-width="{width}" stroke-linejoin="round" stroke-linecap="round"/>'


def box(x, y, wide, tall, round_, fill, stroke=INK, width=8):
    return f'<rect x="{x}" y="{y}" width="{wide}" height="{tall}" rx="{round_}" fill="{fill}" stroke="{stroke}" stroke-width="{width}"/>'


def disc(x, y, radius, fill, stroke=INK, width=8):
    return f'<circle cx="{x}" cy="{y}" r="{radius}" fill="{fill}" stroke="{stroke}" stroke-width="{width}"/>'


def word(x, y, text, size, fill=INK):
    return f'<text x="{x}" y="{y + size * 0.36}" font-family="Arial Rounded MT Bold" font-size="{size}" text-anchor="middle" fill="{fill}">{text}</text>'


def button(x, y, radius, mark="", jumps=False):
    face = disc(x, y, radius, JUMP if jumps else DARK, width=6)
    return face + mark


def arrow(x, y, way, fill):
    s = 8.5
    points = {"down": ((-s, -s * 0.6), (s, -s * 0.6), (0, s * 0.8)), "up": ((-s, s * 0.6), (s, s * 0.6), (0, -s * 0.8)),
              "left": ((s * 0.6, -s), (s * 0.6, s), (-s * 0.8, 0)), "right": ((-s * 0.6, -s), (-s * 0.6, s), (s * 0.8, 0))}[way]
    return f'<polygon points="{" ".join(f"{x + a},{y + b}" for a, b in points)}" fill="{fill}"/>'


def stick(x, y, radius):
    return disc(x, y, radius, DARK) + disc(x, y - 4, radius * 0.68, "#7a70a3", width=5) + path(f"M{x - radius * 0.34} {y - radius * 0.36} Q{x} {y - radius * 0.62} {x + radius * 0.34} {y - radius * 0.36}", stroke=SHINE, width=4)


def diamond(x, y, marks):
    """The four buttons: top, right, bottom and left. The bottom one jumps."""
    places = ((0, -39), (39, 0), (0, 39), (-39, 0))
    out = ""
    for n, (across, down) in enumerate(places):
        jumps = n == 2
        ink = INK if jumps else SHINE
        at = (x + across, y + down)
        mark = marks[n]
        drawn = arrow(*at, mark, ink) if len(mark) > 1 else word(*at, mark, 23, ink) if mark else ""
        out += button(*at, 20, drawn, jumps)
    return out


def joy_con(stick_x, buttons_x, marks, sign_x, sign):
    left, right, top, bottom = 22, 458, 78, 250
    # The rail is straight and the back of the hand is round.
    shape = f"M{left + 14} {top} H{right - 14} Q{right} {top} {right} {top + 16} V{bottom - 84} Q{right} {bottom} {right - 84} {bottom} H{left + 84} Q{left} {bottom} {left} {bottom - 84} V{top + 16} Q{left} {top} {left + 14} {top} Z"
    rail = box(60, 56, 360, 26, 6, DARK, width=7) + box(108, 44, 84, 22, 9, BODY, width=7) + box(288, 44, 84, 22, 9, BODY, width=7)
    low = path(f"M{left + 12} {bottom - 74} Q{left + 18} {bottom - 14} {left + 84} {bottom - 13} H{right - 84} Q{right - 18} {bottom - 14} {right - 12} {bottom - 74}", stroke=SHADE, width=13)
    shine = path(f"M{left + 22} {top + 20} H{left + 70}", stroke=SHINE, width=9)
    names = word(150, 55, "SL", 17) + word(330, 55, "SR", 17)
    return rail + names + path(shape, BODY) + low + path(shape) + shine + stick(stick_x, 160, 43) + diamond(buttons_x, 158, marks) + word(sign_x, 108, sign, 42)


def pad():
    shape = "M150 58 Q240 44 330 58 Q396 54 418 104 Q456 186 446 238 Q436 268 404 256 Q380 246 350 204 Q338 192 318 192 H162 Q142 192 130 204 Q100 246 76 256 Q44 268 34 238 Q24 186 62 104 Q84 54 150 58 Z"
    cross = path("M176 130 V176 M153 153 H199", stroke=INK, width=27) + path("M176 132 V174 M155 153 H197", stroke=DARK, width=15)
    shoulders = path("M98 60 Q122 34 168 40 V62 Z", BODY, width=8) + path("M382 60 Q358 34 312 40 V62 Z", BODY, width=8)
    low = path("M46 236 Q56 252 78 240 M434 236 Q424 252 402 240", stroke=SHADE, width=11)
    menu = disc(222, 100, 7, DARK, width=5) + disc(258, 100, 7, DARK, width=5)
    faces = "".join(button(350 + x, 116 + y, 15.5, jumps=y > 0) for x, y in ((0, -31), (31, 0), (0, 31), (-31, 0)))
    return shoulders + path(shape, BODY) + low + path(shape) + path("M92 88 Q104 72 128 72", stroke=SHINE, width=9) + stick(122, 118, 32) + cross + stick(298, 156, 26) + faces + menu


def cap(x, y, wide, text, jumps=False, size=30):
    fill, under = (JUMP, JUMP_SHADE) if jumps else (BODY, SHADE)
    return box(x, y, wide, 66, 13, under) + box(x, y, wide, 55, 13, fill) + word(x + wide / 2, y + 28, text, size)


def keys(top, row, jump, jump_x):
    start = 132
    out = cap(start + 74, 36, 66, top)
    for n, text in enumerate(row):
        out += cap(start + n * 74, 110, 66, text)
    return out + cap(jump_x, 184, 246, jump, True, 32)


def turned(x, y, angle):
    return f'<g transform="rotate({angle} {x} {y})">' + path(f"M{x} {y + 13} V{y - 11} M{x - 10} {y - 1} L{x} {y - 13} L{x + 10} {y - 1}", width=6) + "</g>"


def arrows(jump):
    marks = turned(239, 64, 0) + turned(165, 138, -90) + turned(239, 138, 180) + turned(313, 138, 90)
    return keys("", ("", "", ""), jump, 116) + marks


PICTURES = {
    "device-joy-left": lambda: joy_con(134, 292, ("up", "right", "down", "left"), 60, "–"),
    "device-joy-right": lambda: joy_con(206, 360, ("Y", "X", "A", "B"), 420, "+"),
    "device-pad": pad,
    "device-keys-left": lambda: keys("W", ("A", "S", "D"), "Espacio", 116),
    "device-keys-right": lambda: arrows("Intro"),
    "device-keys-left-en": lambda: keys("W", ("A", "S", "D"), "Space", 116),
    "device-keys-right-en": lambda: arrows("Enter"),
}

for name, draw in PICTURES.items():
    picture = f'<svg xmlns="http://www.w3.org/2000/svg" width="{WIDTH}" height="{HEIGHT}" viewBox="0 0 {WIDTH} {HEIGHT}">{draw()}</svg>'
    subprocess.run(["rsvg-convert", "-o", ART / f"{name}.png"], input=picture.encode(), check=True)


def person(x, coat, shade):
    body = path(f"M{x - 38} 156 V132 Q{x - 38} 100 {x} 100 Q{x + 38} 100 {x + 38} 132 V156 Z", coat)
    return body + disc(x, 74, 28, "#f2c79b", width=9) + path(f"M{x - 33} 66 Q{x - 30} 32 {x} 34 Q{x + 30} 32 {x + 33} 66 Z", shade)


icon = f'<svg xmlns="http://www.w3.org/2000/svg" width="192" height="192" viewBox="0 0 192 192">{person(56, "#f78c73", "#2f3f74")}{person(136, "#3fb8b0", "#2f3f74")}</svg>'
subprocess.run(["rsvg-convert", "-o", ART / "icon-players.png"], input=icon.encode(), check=True)

lines = path("M96 26 V166 M28 96 H164 M40 60 Q96 84 152 60 M40 132 Q96 108 152 132", width=7)
globe = disc(96, 96, 70, "#3fb8b0", width=10) + path("M96 26 Q50 96 96 166 Q142 96 96 26 Z", "#8fdcd3", width=7) + lines
icon = f'<svg xmlns="http://www.w3.org/2000/svg" width="192" height="192" viewBox="0 0 192 192">{globe}</svg>'
subprocess.run(["rsvg-convert", "-o", ART / "icon-language.png"], input=icon.encode(), check=True)
