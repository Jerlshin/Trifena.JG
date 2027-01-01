"""Prints every hour of every world in every style, for wide windows and phones, with a proof sheet each.

    python3 scripts/worlds/print.py [natural] [artistic] [painting] [letter] [river] [coast]

Needs Python 3.11, NumPy, SciPy, Pillow and `cwebp`, and OpenCV and Matplotlib for the natural
letter. No model, no network. The masters in `art/` are never changed.
"""

import shutil
import subprocess
import sys
import tempfile
from concurrent.futures import ProcessPoolExecutor
from pathlib import Path

import canvas
import coast
import letter
import river
from press import Image, MASTERS

OUT = Path(__file__).resolve().parents[2] / "public" / "art"
STYLES = ["natural", "artistic", "painting"]
WORLDS = ["letter", "river", "coast"]
HOURS = ["morning", "golden", "evening", "night"]
# The largest files a window and a phone are asked to fetch.
WIDE, PHONE, BANK, PATH = 285_000, 188_000, 180_000, 180_000


def encode(image, out, limit, step=4):
    with tempfile.TemporaryDirectory() as desk:
        source, done = Path(desk, "print.png"), Path(desk, "print.webp")
        image.save(source)
        for quality in range(84, 35, -step):
            subprocess.run(
                [
                    "cwebp",
                    "-quiet",
                    "-m",
                    "6",
                    "-sharp_yuv",
                    "-q",
                    str(quality),
                    str(source),
                    "-o",
                    str(done),
                ],
                check=True,
            )
            if done.stat().st_size <= limit:
                break
        if done.stat().st_size > limit:
            raise ValueError(f"{out} exceeds {limit} bytes")
        shutil.move(done, out)
    return f"{out.relative_to(OUT)} {image.size} q{quality} {out.stat().st_size}"


def upright(image, centre):
    """Phones get the right-hand part of a wide print, two to three."""
    width = round(image.height * 2 / 3)
    left = round(min(max(centre * image.width - width / 2, 0), image.width - width))
    return image.crop((left, 0, left + width, image.height))


def finish(plate, grain=0.011, edge=None):
    return (plate.washi(grain).crisp() if edge is None else plate.washi(grain).crisp(edge)).image()


def natural(world, hour):
    """The landscapes as they are seen from the path. Letter has a master of its own for a phone."""
    if world == "letter":
        wide, phone = (finish(getattr(letter, hour)(shape), 0.009, 0.45) for shape in ("wide", "tall"))
        return wide, phone.resize((960, round(phone.height * 960 / phone.width)), Image.LANCZOS)
    wide = finish(getattr({"river": river, "coast": coast}[world], hour)())
    return wide, upright(wide, {"river": 0.765, "coast": 0.80}[world])


def composed(style, world, hour):
    """The folk prints and the paintings share one composition."""
    wide = canvas.horizon(style, world, hour)
    return wide, upright(wide, {"letter": .739, "river": .708, "coast": .708}[world])


def place(style):
    """The artistic prints keep the addresses they were first published under."""
    return OUT if style == "artistic" else OUT / style


def pull(job):
    style, world, hour = job
    wide, phone = natural(world, hour) if style == "natural" else composed(style, world, hour)
    name = str(place(style) / f"{world}-{hour}")
    step = 3 if style == "natural" else 4
    lines = [
        encode(wide, Path(f"{name}.webp"), WIDE, step),
        encode(phone, Path(f"{name}-phone.webp"), PHONE, step),
    ]
    lines.append(encode(canvas.bank(style, world, hour), Path(f"{name}-bank.webp"), BANK))
    lines.append(encode(canvas.passage(style, world, hour), Path(f"{name}-path.webp"), PATH))
    return lines


# What a picker shows of each print: the middle of the view, and how much of the width it takes.
VIEWS = {
    "natural": {"letter": (0.70, 0.50, 0.74), "river": (0.74, 0.50, 0.80), "coast": (0.76, 0.47, 0.80)},
    "artistic": {"letter": (0.73, 0.50, 0.64), "river": (0.68, 0.48, 0.68), "coast": (0.68, 0.46, 0.71)},
}
VIEWS["painting"] = VIEWS["artistic"]


def proofs(style):
    """Three places across, four hours down. The pickers show these and never load the large prints."""
    w, h = 352, 150
    sheet = Image.new("RGB", (w * 3, h * 4))
    for column, (world, (x, y, share)) in enumerate(VIEWS[style].items()):
        for row, hour in enumerate(HOURS):
            im = Image.open(place(style) / f"{world}-{hour}.webp").convert("RGB")
            wide = share * im.width
            tall = wide * h / w
            left = min(max(x * im.width - wide / 2, 0), im.width - wide)
            top = min(max(y * im.height - tall / 2, 0), im.height - tall)
            cell = im.resize((w, h), Image.LANCZOS, box=(left, top, left + wide, top + tall))
            sheet.paste(cell, (column * w, row * h))
    return encode(sheet, place(style) / "proofs.webp", 170_000)


if __name__ == "__main__":
    asked = sys.argv[1:]
    styles = [s for s in STYLES if s in asked] or STYLES
    places = [w for w in WORLDS if w in asked] or WORLDS
    jobs = [(style, world, hour) for style in styles for world in places for hour in HOURS]
    with ProcessPoolExecutor(4) as press:
        for lines in press.map(pull, jobs):
            print("\n".join(lines))
    for style in styles:
        print(proofs(style))
    if "artistic" in styles:
        for name, width, budget in [("pair", 840, 125_000), ("book", 576, 94_000)]:
            spot = Image.open(MASTERS / f"{name}.webp")
            spot.thumbnail((width, width), Image.LANCZOS)
            print(encode(spot, OUT / f"{name}.webp", budget))
