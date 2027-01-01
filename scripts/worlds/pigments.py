"""Takes the colours of the app from the prints of the two bolder styles and writes them into the tokens.

    python3 scripts/worlds/pigments.py

Every new tone is exactly as light or dark as the natural tone it replaces, so the contrast that was
measured for the natural style holds for the others as well. Only hue and strength come from the print.
"""

import re
from pathlib import Path

import numpy as np
from press import Image, LUMA, linear, rgb, screenwise

ROOT = Path(__file__).resolve().parents[2]
TOKENS = ROOT / "src/design-system/tokens.css"
HOURS = ["morning", "golden", "evening", "night"]
WORLDS = ["river", "letter", "coast"]

# The natural tones, which set how light every other tone has to be.
SKY = {
    ("river", "morning"): ("fde8c8", "f8f2e3", "0c3228", "286959"),
    ("river", "golden"): ("fbcfac", "fdeada", "33261f", "3f5f58"),
    ("river", "evening"): ("2b2540", "252238", "fff0da", "a9c0e0"),
    ("river", "night"): ("041d2a", "0e2530", "fff2cd", "a0d4cd"),
    ("letter", "morning"): ("ecdcd1", "f5eeeb", "35213a", "62568c"),
    ("letter", "golden"): ("fdcb9c", "fce9d8", "3b1f33", "6d4a7c"),
    ("letter", "evening"): ("35284f", "2a2342", "fdebdc", "cdb8e8"),
    ("letter", "night"): ("111631", "171c38", "f7ecdf", "b7bdec"),
    ("coast", "morning"): ("ece9db", "e7eff2", "132f49", "285781"),
    ("coast", "golden"): ("f8ccaa", "fdeadb", "2a2744", "3c5288"),
    ("coast", "evening"): ("2b284c", "262543", "ffeedd", "b9bdf0"),
    ("coast", "night"): ("0c1936", "122040", "fff0d6", "a5ccef"),
}
PAPER = {
    "light": ("f8f7ef", "fffef9", "eeefe5", "e3e7da", "fffef9", "dce1d5", "78887c"),
    "dark": ("0b1c25", "122934", "1b343d", "254350", "17313b", "2d464e", "819999"),
}
NAMES = ("bg-canvas", "bg-surface", "bg-surface-subtle", "bg-surface-hover", "bg-elevated",
         "border-subtle", "border-strong")
# How strong the colour of each tone is: canvas, surface, subtle, hover, elevated, both borders.
STRENGTH = {
    ("artistic", "light"): (.05, .02, .058, .078, .02, .085, .1),
    ("artistic", "dark"): (.055, .062, .07, .08, .068, .075, .09),
    ("painting", "light"): (.016, .006, .021, .032, .006, .03, .045),
    ("painting", "dark"): (.034, .038, .044, .052, .042, .046, .05),
}
# The ground of a page by day and after dark, as an angle on the colour wheel. Folk art lies on warm
# paper and on lacquer, the paintings on primed linen in the air of their place.
GROUND = {
    ("artistic", "river"): (88, 162), ("artistic", "letter"): (38, 348), ("artistic", "coast"): (92, 262),
    ("painting", "river"): (120, 178), ("painting", "letter"): (350, 305), ("painting", "coast"): (212, 236),
}
GOLD = 78


def lab(c):
    l, m, s = np.cbrt(np.array([[.4122214708, .5363325363, .0514459929],
                                [.2119034982, .6806995451, .1073969566],
                                [.0883024619, .2817188376, .6299787005]]) @ linear(c))
    return np.array([.2104542553 * l + .793617785 * m - .0040720468 * s,
                     1.9779984951 * l - 2.428592205 * m + .4505937099 * s,
                     .0259040371 * l + .7827717662 * m - .808675766 * s])


def back(L, C, h):
    a, b = C * np.cos(np.radians(h)), C * np.sin(np.radians(h))
    l, m, s = (L + .3963377774 * a + .2158037573 * b) ** 3, (L - .1055613458 * a - .0638541728 * b) ** 3, (
        L - .0894841775 * a - 1.291485548 * b) ** 3
    return np.array([4.0767416621 * l - 3.3077115913 * m + .2309699292 * s,
                     -1.2684380046 * l + 2.6097574011 * m - .3413193965 * s,
                     -.0041960863 * l - .7034186147 * m + 1.707614701 * s])


def tone(like, strength, hue):
    """The colour of this hue that gives off as much light as `like`. It pales where a screen ends."""
    want = float(linear(rgb(like)) @ LUMA)
    while True:
        lo, hi = 0.0, 1.0
        for _ in range(40):
            mid = (lo + hi) / 2
            if float(back(mid, strength, hue) @ LUMA) < want:
                lo = mid
            else:
                hi = mid
        c = back(lo, strength, hue)
        if c.min() >= -.0005 and c.max() <= 1.0005 or strength < .001:
            return "#" + "".join(f"{round(v * 255):02x}" for v in screenwise(np.clip(c, 0, 1)))
        strength *= .94


def seen(path, box):
    """Hue and strength of what one part of a print amounts to."""
    im = Image.open(path).convert("RGB")
    x0, y0, x1, y1 = box
    a = np.asarray(im.crop((int(x0 * im.width), int(y0 * im.height), int(x1 * im.width), int(y1 * im.height))))
    _, p, q = lab(screenwise(linear(a.reshape(-1, 3) / 255).mean(0)))
    return float(np.hypot(p, q)), float(np.degrees(np.arctan2(q, p))) % 360


def block(selector, pairs):
    return selector + " {\n" + "".join(f"  --{k}: {v};\n" for k, v in pairs) + "}\n"


out = []
for style in ("artistic", "painting"):
    desk = ROOT / "public/art" / ("" if style == "artistic" else style)
    for world in WORLDS:
        for i, theme in enumerate(("light", "dark")):
            hue = GROUND[style, world][i]
            tones = []
            for name, like, strength in zip(NAMES, PAPER[theme], STRENGTH[style, theme]):
                gilt = style == "artistic" and name.startswith("border")
                tones.append((name, tone(like, strength, GOLD if gilt else hue)))
            out.append(block(f':root[data-theme="{theme}"]:where([data-colour="{style}"][data-world="{world}"])', tones))
        for hour in HOURS:
            sky, shade, ink, water = SKY[world, hour]
            air, angle = seen(desk / f"{world}-{hour}.webp", (.02, .05, .42, .42))
            # The closing scene gives the water its strength. Its gold would only muddy the hue.
            deep, _ = seen(desk / f"{world}-{hour}-bank.webp", (.1, .1, .9, .9))
            day = hour in ("morning", "golden")
            tide, ground = GROUND[style, world][1], GROUND[style, world][0 if day else 1]
            more = 1.15 if style == "artistic" else 1
            out.append(block(f':root[data-world="{world}"]:where([data-colour="{style}"][data-light="{hour}"])', [
                ("paper-sky", tone(sky, min(air * more, .12), angle)),
                ("shade", tone(shade, min(max(air * .5, .02) * more, .05), ground)),
                ("ink-sky", tone(ink, .05, tide if day else angle)),
                ("water", tone(water, min(max(deep, .07) * more, .13), tide)),
            ]))

start, end = "/* pigments.py writes from here */\n", "/* to here */\n"
css = TOKENS.read_text()
if start not in css:
    raise SystemExit("The tokens have no place for these colours.")
css = re.sub(re.escape(start) + ".*?" + re.escape(end), lambda _: start + "".join(out) + end, css, flags=re.S)
TOKENS.write_text(css)
print(len(out), "sets of tones")
