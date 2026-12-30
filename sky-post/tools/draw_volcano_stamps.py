#!/usr/bin/env python3
"""Cut ten little landscapes for the volcano album. Run with rsvg-convert on PATH."""
import subprocess
import sys

from draw_season_three import ART, DEFS, at, disc, path, rect, svg

PAPER = "#ffebbe"
SUN = "#ffe47f"
FIRE = "#fa6636"
RUST = "#bc3540"
NIGHT = "#25134e"
INK = "#331759"
MINT = "#9ef2ce"
JADE = "#24c9be"
LAGOON = "#0074ac"
ICE = "#fff4d4"
VIOLET = "#7150ac"


def oval(x, y, w, h, color):
    return f'<ellipse cx="{x}" cy="{y}" rx="{w}" ry="{h}" fill="{color}"/>'


def line(d, color, width=5):
    return path(d, stroke=color, width=width)


def sky(top, bottom):
    return f'<linearGradient id="sky" x2="0" y2="1"><stop stop-color="{top}"/><stop offset="1" stop-color="{bottom}"/></linearGradient>'


def star(x, y, size, color=SUN):
    return at(x, y, path("M0 -12 Q1 -1 11 0 Q1 1 0 12 Q-1 1 -11 0 Q-1 -1 0 -12Z", color), size / 12)


def cumulus(x, y, size):
    body = path("M-113 19 Q-109 -8 -84 -7 Q-72 -52 -31 -37 C-15 -92 57 -68 54 -25 Q90 -28 92 1 Q140 13 106 38 C72 56 -99 61 -113 19Z", "#bdb9ec")
    body += path("M-113 19 Q-109 -8 -84 -7 Q-72 -52 -31 -37 C-15 -92 57 -68 54 -25 Q90 -28 92 1 Q62 -7 48 10 Q28 -9 14 9 Q-2 37 -41 19 Q-51 8 -69 27 Q-84 34 -113 19Z", ICE)
    body += path("M-31 -37 Q-8 -63 21 -56 Q-9 -74 -31 -37", SUN)
    return at(x, y, body, size)


def foam(x, y, size, turn=0):
    body = path("M-40 0 C-80 -49 -23 -146 -91 -233 Q-120 -263 -151 -230 Q-149 -298 -100 -291 Q-83 -335 -34 -316 C16 -374 79 -311 59 -285 Q142 -282 131 -221 Q100 -257 79 -229 C37 -187 26 -108 56 0Z", LAGOON)
    body += path("M-31 0 C-25 -78 -10 -165 -63 -219 Q-129 -299 -151 -230 Q-149 -298 -100 -291 Q-83 -335 -34 -316 C16 -374 79 -311 59 -285 Q142 -282 131 -221 Q117 -270 49 -224 C9 -172 0 -91 43 0Z", JADE)
    body += path("M-151 -230 Q-149 -298 -100 -291 Q-83 -335 -34 -316 C16 -374 79 -311 59 -285 Q142 -282 131 -221 Q95 -283 41 -247 Q35 -265 10 -258 Q-25 -254 -32 -226 Q-44 -256 -78 -246 Q-132 -281 -151 -230Z", ICE)
    body += path("M-1 -231 C-26 -197 2 -115 2 -79 Q-25 -143 -24 -189 Q-30 -240 -53 -233 Q-24 -273 -1 -231 M50 -265 Q75 -294 109 -252 Q66 -267 25 -216Z", MINT)
    for dx, dy, r in [(-123, -193, 13), (-96, -175, 6), (86, -171, 10), (107, -197, 8), (92, -306, 12)]:
        body += disc(dx, dy, r, MINT)
    return at(x, y, body, size, turn)


def spring():
    out = disc(313, 217, 134, SUN)
    out += path("M35 228 L135 283 186 216 339 299 447 203 500 231 V450 H35Z", VIOLET)
    out += path("M35 378 L89 300 114 312 153 276 244 354 350 312 416 332 490 283 V460 H35Z", INK)
    for y, w, color in [(444, 273, "#f7b55c"), (422, 231, PAPER), (412, 221, LAGOON), (402, 212, MINT), (396, 191, JADE), (385, 129, LAGOON)]:
        out += oval(248, y, w, w / 6, color)
    out += foam(260, 390, 0.88, 2)
    out += path("M174 397 Q158 362 199 379 Q218 341 258 370 Q301 342 318 374 Q355 349 358 388 Q344 401 298 396 Q286 418 250 402 Q196 413 174 397", ICE)
    return "#5e40a5", "#ff8668", out + star(380, 106, 20) + star(101, 178, 14)


def bubble():
    out = disc(247, 257, 157, "#f2b1d6") + disc(242, 255, 149, JADE) + disc(245, 260, 136, LAGOON)
    out += path("M133 296 Q180 403 300 381 Q173 424 133 296", MINT)
    out += cumulus(243, 264, 1.04)
    out += line("M136 184 Q162 130 225 127", ICE, 16) + disc(252, 127, 6, ICE)
    out += line("M329 363 Q374 334 380 280", SUN, 8)
    for x, y, r in [(418, 125, 22), (360, 85, 8), (94, 381, 15), (131, 416, 8)]:
        out += disc(x, y, r, JADE) + disc(x - r * 0.28, y - r * 0.42, r * 0.25, ICE)
    return NIGHT, "#6341a3", out + star(377, 321, 29, ICE) + star(97, 150, 16)


def boot():
    out = oval(250, 397, 240, 56, "#235f8f") + oval(249, 392, 178, 47, "#de6f24")
    out += oval(249, 380, 177, 42, SUN) + oval(249, 377, 154, 29, INK)
    out += path("M158 119 L276 108 296 229 Q306 260 360 254 Q438 254 430 341 L403 357 215 362 131 340 Q119 309 143 270Z", "#a43235")
    out += path("M175 146 L261 128 Q256 233 299 272 Q343 288 361 266 Q401 260 419 311 Q357 291 338 320 L184 310Z", "#df6638")
    out += path("M131 331 Q201 310 266 336 Q352 357 430 323 L437 361 C392 387 302 385 243 366 L204 365 204 380 126 371Z", INK)
    out += path("M119 107 Q168 84 292 100 L284 172 Q244 155 140 175Z", "#f95852")
    out += path("M119 107 Q190 82 292 100 Q274 135 137 132Z", RUST)
    for i in range(3):
        x, y = 210 + i * 11, 198 + i * 31
        out += disc(x, y, 13, INK) + line(f"M{x} {y} l63 -11", SUN, 9)
    out += path("M94 394 Q67 311 134 385 Q64 353 74 424 Q42 351 94 394 M372 399 Q407 347 456 388 Q421 385 398 406Z", MINT)
    return "#ffc454", "#fc8b51", out + star(384, 145, 26, ICE)


def arch():
    out = disc(308, 221, 130, SUN) + disc(308, 221, 104, ICE)
    out += path("M28 310 L125 240 151 263 223 239 294 294 380 230 500 314 V431 H28Z", RUST)
    out += path("M20 364 Q124 324 268 351 Q403 381 510 324 V520 H20Z", "#ffba32")
    out += path("M52 342 Q160 341 202 365 C247 392 383 361 434 391 Q379 375 305 397 Q208 423 132 368Z", FIRE)
    out += path("M142 390 Q200 419 336 422 Q424 424 507 399 L477 490 H42 V426 Q67 412 224 450Z", RUST)
    out += path("M-12 213 L112 195 143 163 203 174 237 140 304 152 348 120 480 129 V480 H360 L383 383 361 330 C350 236 197 207 162 310 L145 389 35 459Z", INK)
    out += path("M32 218 L112 195 143 163 203 174 237 140 304 152 348 120 490 129 V161 L367 148 310 184 234 165 195 198 139 185 107 230Z", VIOLET)
    out += path("M170 296 Q197 230 276 238 Q350 235 380 325 L421 380 425 480 H354 L378 383 353 338 Q322 231 170 296Z", "#773253")
    for x, y, foot in [(70, 124, 234), (101, 98, 221), (133, 138, 202)]:
        out += path(f"M{x} {foot} V{y} l16 -7 17 10 V{foot + 4}Z", INK)
        out += path(f"M{x + 18} {foot - 12} V{y + 9} l15 -6 V{foot - 26}Z", "#503380")
        out += path(f"M{x} {y} l16 -7 17 10 -15 7Z", "#a96cbd")
    return "#6d3180", "#ff6050", out + star(204, 103, 13) + star(420, 358, 17) + star(244, 380, 11, ICE)


def echo():
    out = path("M0 0 H512 V512 H0Z", NIGHT)
    # The roof and the reflection of the river frame seven answering voices.
    for i, (x, y, w) in enumerate([(41, 297, 82), (119, 204, 81), (189, 151, 77), (260, 183, 87), (340, 122, 70), (404, 215, 83)]):
        out += path(f"M{x} 31 h{w + 5} L{x + w * .62} {y} {x} {y - 51}Z", "#2455ac" if i % 2 else VIOLET)
        out += path(f"M{x + w * .62} {y} l-13 -77 L{x + w + 5} 31Z", JADE)
    for i in range(7):
        x, y = 116 + 39 * i, 293 - 6 * i
        height = 22 + 15 * i
        out += at(x, y, path("M0 -88 Q100 -9 0 88 Q61 0 0 -88", ICE if i % 2 else MINT), height / 88)
    out += path("M20 468 V388 L139 361 201 398 291 372 371 424 452 382 513 424 V482Z", LAGOON)
    out += path("M105 413 L186 400 240 426 321 394 409 440 303 420 252 451Z", JADE)
    return NIGHT, NIGHT, out + star(132, 196, 16, SUN) + star(391, 382, 12, ICE)


def rainbow():
    out = disc(224, 261, 161, "#f38162")
    for radius, color in [(137, FIRE), (116, SUN), (95, MINT), (74, LAGOON), (53, VIOLET)]:
        out += disc(218, 263, radius, color)
    out += path("M40 265 H400 L475 193 V492 H40Z", VIOLET)
    out += cumulus(129, 296, 0.80) + cumulus(378, 279, 0.95)
    out += path("M0 355 Q152 321 275 395 Q371 435 510 344 V512 H0Z", NIGHT)
    out += foam(144, 478, 0.91, 23)
    return "#38449e", "#d788a4", out + star(112, 99, 18) + star(370, 135, 23, ICE)


def boat():
    out = disc(312, 236, 119, SUN)
    out += path("M40 180 L123 256 178 189 266 244 293 227 332 268 375 198 520 156 V306 H40Z", VIOLET)
    out += path("M15 302 L104 221 209 316 353 275 450 250 501 186 V387 H15Z", INK)
    out += path("M40 300 Q165 277 286 317 T494 301 V512 H40Z", JADE)
    for i, (x, y, w) in enumerate([(137, 359, 85), (257, 389, 146), (247, 410, 48), (345, 353, 98), (399, 433, 62)]):
        out += oval(x, y, w, 7, LAGOON if i % 2 else MINT)
    hull = path("M86 236 L195 271 253 161 301 270 436 222 334 371 174 371Z", "#7466ab")
    hull += path("M192 287 L253 161 259 315Z", ICE)
    hull += path("M261 308 L253 161 315 283Z", "#c2a7c7")
    hull += path("M86 236 L347 342 334 371 174 371Z", "#f7cd9f")
    hull += path("M174 371 L436 222 334 371Z", "#ffefce")
    for x, y, r in [(145, 287, 10), (164, 311, 7), (202, 311, 12), (276, 331, 13), (309, 351, 6), (353, 299, 10), (337, 319, 5)]:
        hull += oval(x, y, r, r * 0.85, "#c67d70")
    out += at(-7, 9, hull, 0.97, -3)
    out += oval(80, 359, 37, 8, LAGOON) + rect(65, 285, 28, 73, "#713151", radius=7)
    out += oval(79, 288, 14, 6, "#f69353") + disc(168, 327, 12, INK)
    rope = "M62 306 L95 303 M62 318 Q88 312 92 317 Q138 381 168 327"
    out += line(rope, INK, 14) + line(rope, SUN, 8)
    return "#ee5e58", "#ffe29c", out + star(192, 106, 20, ICE)


def drop():
    out = cumulus(278, 133, 1.26)
    for dy, w, color in [(404, 184, "#234d9b"), (402, 152, "#36c4c0"), (399, 135, NIGHT), (393, 91, MINT), (392, 69, LAGOON)]:
        out += oval(251, dy, w, 0.22 * w, color)
    out += path("M249 174 C230 239 170 263 170 318 C170 428 336 413 336 320 Q339 276 249 174Z", MINT)
    out += path("M257 214 C245 255 198 269 198 323 C196 390 315 386 317 323 Q317 284 257 214Z", JADE)
    out += path("M239 311 Q292 322 298 269 Q349 359 250 372 Q213 367 198 326 Q218 355 239 311", LAGOON)
    return "#494099", "#24114b", out + oval(217, 306, 12, 21, ICE) + star(118, 236, 23) + star(397, 264, 15, ICE)


def crater():
    out = disc(254, 250, 146, "#d24644") + disc(250, 257, 124, "#fd893d") + disc(250, 263, 103, SUN)
    out += path("M30 403 Q129 340 187 213 Q256 251 325 206 Q378 337 494 392 V490 H30Z", INK)
    out += path("M110 439 L183 326 171 393 248 257 258 363 288 307 313 389 412 446Z", VIOLET)
    out += path("M186 211 Q255 185 326 207 Q340 255 387 317 Q358 323 336 285 Q314 268 326 326 T312 377 Q302 383 293 343 L272 274 Q258 236 245 312 Q238 343 198 364 Q159 381 154 415 Q129 428 136 391 Q142 357 182 335 Q214 299 199 284 Q190 274 179 292 Q145 340 136 307 Q171 252 186 211Z", FIRE)
    out += path("M185 213 Q233 170 322 206 Q337 239 307 222 Q280 211 266 245 Q239 269 218 231 Q175 246 185 213", SUN)
    out += oval(255, 213, 58, 12, ICE)
    for x, y, w, h, spin in [(219, 136, 8, 39, -22), (266, 125, 10, 52, 9), (309, 150, 6, 30, 42), (187, 162, 5, 23, -35)]:
        out += at(x, y, oval(0, 0, w, h, SUN), 1.0, spin)
    return NIGHT, "#a74463", out + star(127, 120, 21) + star(387, 198, 17) + star(112, 331, 12)


def balloon():
    out = disc(369, 161, 67, SUN) + disc(396, 146, 65, "#484294")
    out += cumulus(91, 372, 1.08) + cumulus(431, 332, 0.63)
    out += line("M212 308 L231 383 M305 310 L275 386", SUN, 8)
    out += path("M233 384 L287 384 281 431 228 431 220 384Z", "#bb542b")
    out += rect(217, 380, 72, 13, SUN, radius=5)
    out += rect(236, 391, 37, 28, ICE, radius=3) + path("M236 391 L255 411 273 391Z", "#ec9864") + disc(255, 406, 6, RUST)
    hull = path("M213 343 C156 289 110 259 115 200 Q123 78 252 78 Q382 78 388 204 C390 265 344 292 289 343Z", "#ec4641")
    hull += path("M219 343 C165 283 137 135 212 84 C168 133 182 269 247 343 M266 343 Q315 218 290 90 Q400 200 273 343Z", PAPER)
    hull += path("M235 341 Q191 206 248 78 Q211 244 251 341 M310 93 Q357 115 377 180 L368 175Z", "#ffae3d")
    hull += path("M115 189 Q252 161 388 189 L387 231 Q252 204 117 231Z", "#164f92")
    for x in range(134, 385, 39):
        y = 192 + ((251 - x) / 117) ** 2 * 15
        hull += at(x, y, path("M-20 1 L0 -18 20 1 0 19Z", SUN))
    out += hull + rect(211, 331, 82, 16, SUN, radius=5)
    out += star(405, 268, 19, ICE) + star(105, 117, 18)
    return "#201952", "#886ec6", out


STAMPS = [spring, bubble, boot, arch, echo, rainbow, boat, drop, crater, balloon]


def paper():
    # A scallop at each corner and ten small punches on each edge.
    outline = ["M19 3"]
    for side in range(4):
        for i in range(10):
            x = 40 + 48 * i
            points = [(x - 11, 3), (x, 30), (x + 11, 3)]
            for _ in range(side):
                points = [(512 - y, x) for x, y in points]
            a, b, c = points
            outline.append(f"L{a[0]} {a[1]} Q{b[0]} {b[1]} {c[0]} {c[1]}")
        outline.append(("L493 3 Q493 19 509 19", "L509 493 Q493 493 493 509",
                        "L19 509 Q19 493 3 493", "L3 19 Q19 19 19 3")[side])
    return path(" ".join(outline) + "Z", PAPER)


def stamp(picture):
    top, bottom, motif = picture()
    mask = f'<clipPath id="paper">{paper()}</clipPath><clipPath id="plate">{rect(51, 51, 410, 410)}</clipPath>'
    body = rect(0, 0, 512, 512, "#f5d399") + rect(15, 15, 482, 482, PAPER, radius=9)
    body += rect(41, 41, 430, 430, INK) + rect(47, 47, 418, 418, "#ffc643")
    body += f'<g clip-path="url(#plate)">{rect(50, 50, 412, 412, "url(#sky)")}{motif}</g>'
    body += '<rect width="512" height="512" filter="url(#grain)" opacity=".37"/>'
    body += '<rect width="512" height="512" filter="url(#fibre)" opacity=".34"/>'
    return svg(512, 512, f'<g clip-path="url(#paper)">{body}</g>', DEFS + sky(top, bottom) + mask)


def main():
    for n, draw in enumerate(STAMPS, 1):
        if len(sys.argv) > 1 and draw.__name__ not in sys.argv[1:]:
            continue
        file = ART / f"stamp-volcano-{n}-{draw.__name__}.png"
        subprocess.run(["rsvg-convert", "-o", file], input=stamp(draw).encode(), check=True)


if __name__ == "__main__":
    main()
