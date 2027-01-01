"""Prints every hour of every world for wide windows and for phones, and the small proof sheet.

    python3 scripts/worlds/print.py [letter] [river] [coast]

Needs Python 3.11, NumPy, SciPy, Pillow, OpenCV, Matplotlib and `cwebp`. No model, no network.
The masters in `art/` are never changed.
"""

import shutil
import subprocess
import sys
import tempfile
from concurrent.futures import ProcessPoolExecutor
from pathlib import Path

import coast
import canvas
import river
from press import Image

OUT = Path(__file__).resolve().parents[2] / "public" / "art"
HOURS = ["morning", "golden", "evening", "night"]
# The largest files a window and a phone are asked to fetch.
WIDE, PHONE = 285_000, 188_000


def encode(image, out, limit):
    with tempfile.TemporaryDirectory() as desk:
        source, done = Path(desk, "print.png"), Path(desk, "print.webp")
        image.save(source)
        for quality in range(84, 35, -4):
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
    return f"{out.name} {image.size} q{quality} {out.stat().st_size}"


def finish(plate, grain=0.011, edge=None):
    return (plate.washi(grain).crisp() if edge is None else plate.washi(grain).crisp(edge)).image()


def upright(image, centre):
    """Phones get the right-hand part of a wide print, two to three."""
    width = round(image.height * 2 / 3)
    left = round(min(max(centre * image.width - width / 2, 0), image.width - width))
    return image.crop((left, 0, left + width, image.height))


def pull(job):
    world, hour = job
    if world == "letter":
        wide = canvas.horizon(world, hour)
        phone = upright(wide, .739)
        water = canvas.bank(world, hour)
    else:
        wide = finish(getattr({"river": river, "coast": coast}[world], hour)())
        phone = upright(wide, {"river": 0.765, "coast": 0.80}[world])
    files = [
        encode(wide, OUT / f"{world}-{hour}.webp", WIDE),
        encode(phone, OUT / f"{world}-{hour}-phone.webp", PHONE),
    ]
    if world == "letter":
        files.append(encode(water, OUT / f"{world}-{hour}-bank.webp", 180_000))
    return files


def proofs():
    """Three places across, four hours down. The pickers show these and never load the large prints."""
    w, h = 420, 179
    sheet = Image.new("RGB", (w * 3, h * 4))
    views = {"letter": (0.73, 0.50, 0.64), "river": (0.74, 0.50, 0.80), "coast": (0.76, 0.47, 0.80)}
    for column, (world, (x, y, share)) in enumerate(views.items()):
        for row, hour in enumerate(HOURS):
            im = Image.open(OUT / f"{world}-{hour}.webp").convert("RGB")
            wide = share * im.width
            tall = wide * h / w
            left = min(max(x * im.width - wide / 2, 0), im.width - wide)
            top = min(max(y * im.height - tall / 2, 0), im.height - tall)
            cell = im.resize((w, h), Image.LANCZOS, box=(left, top, left + wide, top + tall))
            sheet.paste(cell, (column * w, row * h))
    return encode(sheet, OUT / "proofs.webp", 112_000)


if __name__ == "__main__":
    wanted = sys.argv[1:] or ["letter", "river", "coast"]
    with ProcessPoolExecutor(4) as press:
        for lines in press.map(pull, [(world, hour) for world in wanted for hour in HOURS]):
            print("\n".join(lines))
    print(proofs())
