"""Prints one carved picture again for another hour. Needs numpy, pillow and scipy, and nothing online.

A print keeps its lines. What changes from hour to hour is the ink: the sky, a hue for every depth,
the rims that face the light, lamps with their own small circle, and a few fine cuts such as stars.
"""

from pathlib import Path

import numpy as np
from PIL import Image, ImageDraw, ImageFilter
from scipy.ndimage import gaussian_filter, sobel

MASTERS = Path(__file__).resolve().parents[2] / "art"
LUMA = np.array([0.2126, 0.7152, 0.0722])


def rgb(h):
    h = h.lstrip("#")
    return np.array([int(h[i : i + 2], 16) for i in (0, 2, 4)], float) / 255


def linear(a):
    return np.where(a <= 0.04045, a / 12.92, ((a + 0.055) / 1.055) ** 2.4)


def screenwise(a):
    a = np.clip(a, 0, 1)
    return np.where(a <= 0.0031308, a * 12.92, 1.055 * a ** (1 / 2.4) - 0.055)


def smooth(lo, hi, v):
    t = np.clip((v - lo) / (hi - lo), 0, 1)
    return t * t * (3 - 2 * t)


def read(source):
    """A print from a file, or one that was just put together."""
    return Image.fromarray(source) if isinstance(source, np.ndarray) else Image.open(source).convert("RGB")


class Plate:
    """Everything is measured in shares of the height, so one recipe fits every size."""

    def __init__(self, source, width=1792):
        im = read(source)
        im = im.resize((width, round(im.height * width / im.width)), Image.LANCZOS)
        self.a = np.asarray(im).astype(float) / 255
        self.h, self.w = self.a.shape[:2]
        self.y, self.x = np.mgrid[0 : self.h, 0 : self.w] / self.h
        self.wide = self.w / self.h
        self.rng = np.random.default_rng(7)

    @property
    def light(self):
        return np.einsum("ijk,k->ij", self.a, LUMA)

    def mix(self, colour, share):
        share = np.asarray(share)[..., None]
        self.a = self.a * (1 - share) + np.asarray(colour) * share
        return self

    def glow(self, colour, amount):
        """Light adds up the way light does, in linear values."""
        self.a = screenwise(linear(self.a) + linear(np.asarray(colour)) * np.asarray(amount)[..., None])
        return self

    def reach(self, x, y, size, power=2.0):
        return np.exp(-((np.hypot(self.x - x * self.wide, self.y - y) / size) ** power))

    def inks(self, ramp, keep=0.35, where=1.0):
        """A ladder of inks from the darkest cut to bare paper. `keep` leaves some of the old hue."""
        steps = np.array([s for s, _ in ramp])
        tones = np.array([rgb(c) for _, c in ramp])
        light = self.light
        new = np.stack([np.interp(light, steps, tones[:, i]) for i in range(3)], -1)
        hue = self.a - light[..., None]
        out = np.clip(new + hue * keep, 0, 1)
        where = np.broadcast_to(np.asarray(where, float), light.shape)[..., None]
        self.a = self.a * (1 - where) + out * where
        return self

    def rims(self, x, y, colour, amount, soft=1.2, where=1.0):
        """Edges that turn towards the light catch it."""
        light = gaussian_filter(self.light, soft)
        gx, gy = sobel(light, 1), sobel(light, 0)
        dx, dy = x * self.wide - self.x, y - self.y
        far = np.hypot(dx, dy) + 1e-6
        # Towards the light the picture gets brighter where a dark form ends.
        edge = np.clip((gx * dx + gy * dy) / far, 0, None)
        edge = gaussian_filter(smooth(0.05, 0.6, edge), 0.6) * np.exp(-far / 0.9)
        return self.glow(colour, edge * amount * where)

    def sky(self, mask, stops, side=None, side_at=None, keep=0.0):
        """A bokashi sky. `stops` run down the page, `side` warms the part near the light, and `keep`
        leaves the cuts of cloud and paper that were there."""
        ys = np.array([s for s, _ in stops])
        tones = np.array([rgb(c) for _, c in stops])
        new = np.stack([np.interp(self.y, ys, tones[:, i]) for i in range(3)], -1)
        if side is not None:
            x, y, size = side_at
            near = self.reach(x, y, size, 1.6)[..., None]
            new = new * (1 - near) + rgb(side) * near
        if keep:
            broad = gaussian_filter(self.a, (self.h * 0.05, self.h * 0.05, 0))
            new = np.clip(new + (self.a - broad) * keep, 0, 1)
        mask = mask[..., None]
        self.a = self.a * (1 - mask) + new * mask
        return self

    def stars(self, mask, count, colour="#f6ecd4", band=None):
        """Every star is one small cut. They thicken a little along the band of the Milky Way."""
        k = 3
        layer = np.zeros((self.h, self.w))
        placed = 0
        while placed < count:
            x, y = self.rng.random() * self.wide, self.rng.random() ** 1.35 * 0.75
            if band and self.rng.random() > 0.35 + 0.65 * np.exp(
                -(((y - band[0] - band[1] * x) / band[2]) ** 2)
            ):
                continue
            px, py = int(x * self.h), int(y * self.h)
            if px >= self.w or py >= self.h or mask[py, px] < 0.9:
                continue
            size = self.rng.random() ** 6
            r = 1 + int(size * 2.2)
            tile = np.zeros((2 * k + 1, 2 * k + 1))
            yy, xx = np.mgrid[-k : k + 1, -k : k + 1]
            tile = np.clip(r * 0.62 + 0.35 - np.hypot(xx, yy), 0, 1) * (0.3 + 0.7 * size**0.3)
            y0, x0 = py - k, px - k
            if y0 < 0 or x0 < 0 or y0 + 2 * k + 1 > self.h or x0 + 2 * k + 1 > self.w:
                continue
            layer[y0 : y0 + 2 * k + 1, x0 : x0 + 2 * k + 1] = np.maximum(
                layer[y0 : y0 + 2 * k + 1, x0 : x0 + 2 * k + 1], tile
            )
            placed += 1
        if band:
            # The band itself is only the dust of stars too small to cut one by one.
            cloud = np.exp(-(((self.y - band[0] - band[1] * self.x) / band[2]) ** 2))
            dust = gaussian_filter(self.rng.random((self.h, self.w)), 0.7)
            dust = smooth(0.62, 0.8, dust) * cloud
            self.mix(rgb(colour), dust * 0.3 * mask)
        return self.mix(rgb(colour), layer * mask)

    def cut(self, draw, colour, share=1.0, soft=0.0, where=1.0, glow=False):
        """Draws with a knife four times finer than the print. `draw` gets a pen and the scale."""
        k = 3
        im = Image.new("L", (self.w * k, self.h * k))
        draw(ImageDraw.Draw(im), self.h * k)
        layer = np.asarray(im.resize((self.w, self.h), Image.LANCZOS)).astype(float) / 255
        if soft:
            layer = gaussian_filter(layer, soft * self.h)
        layer = np.clip(layer, 0, 1) * share * where
        colour = rgb(colour) if isinstance(colour, str) else colour
        return self.glow(colour, layer) if glow else self.mix(colour, layer)

    def motes(self, spots, colour, size=0.0022, amount=1.0):
        """Fireflies, pollen, spray: a small hot core in a soft ring."""
        core = np.zeros((self.h, self.w))
        for x, y, s in spots:
            core = np.maximum(
                core, self.reach(x, y, size * s, 2) + 0.16 * self.reach(x, y, size * s * 5, 1.3)
            )
        return self.glow(rgb(colour), core * amount)

    def veil(self, y, height, colour, share, left=0.0, right=9.0, where=1.0):
        """One band of mist with a cut lower edge that runs out at both ends."""
        rough = gaussian_filter(self.rng.random((1, self.w)), (0, self.h * 0.07))[0]
        rough = (rough - rough.mean()) / (rough.std() + 1e-9) * height * 0.28
        band = smooth(y - height, y, self.y - rough) * (1 - smooth(y, y + height * 0.45, self.y - rough))
        ends = smooth(left * self.wide, (left + 0.14) * self.wide, self.x) * (
            1 - smooth((right - 0.14) * self.wide, right * self.wide, self.x)
        )
        return self.mix(rgb(colour), band * ends * share * where)

    def washi(self, amount=0.011):
        """Fibres and grain of the paper, at the size of the finished print."""
        fine = gaussian_filter(self.rng.normal(size=(self.h, self.w)), 0.7)
        long = gaussian_filter(self.rng.normal(size=(self.h, self.w)), (0.6, 5))
        tooth = fine / fine.std() * 0.75 + long / long.std() * 0.5
        self.a = np.clip(self.a * (1 + tooth[..., None] * amount), 0, 1)
        return self

    def crisp(self, amount=0.55, radius=1.3):
        im = Image.fromarray((np.clip(self.a, 0, 1) * 255).round().astype("uint8"))
        im = im.filter(ImageFilter.UnsharpMask(radius, int(amount * 100), 2))
        self.a = np.asarray(im).astype(float) / 255
        return self

    def image(self):
        return Image.fromarray((np.clip(self.a, 0, 1) * 255).round().astype("uint8"))
