"""Open coast. The day and the night are two carvings of the same place, each with masks of its own."""

from matplotlib.path import Path
from press import MASTERS, Plate, gaussian_filter, np, rgb, smooth
from scipy.ndimage import median_filter

DAY, NIGHT = MASTERS / "coast-day.webp", MASTERS / "coast-night.webp"
SUN = (0.7365, 0.2675)
MOON = (0.741, 0.2435)


def day_masks():
    p = Plate(DAY)
    a, L = p.a, p.light
    r, g, b = a[..., 0], a[..., 1], a[..., 2]
    above = 1 - smooth(0.571, 0.577, p.y)
    disc = smooth(0.3, 0.45, r - g) * p.reach(*SUN, 0.078, 10)
    plant = smooth(0.22, 0.34, (r + g) / 2 - b) * smooth(1.42, 1.5, p.x) * smooth(0.3, 0.42, p.y)
    sky = smooth(0.60, 0.67, L) * above * (1 - disc) * (1 - plant)
    sky *= 1 - np.exp(-(((p.x - 1.585) / 0.05) ** 8 + ((p.y - 0.425) / 0.035) ** 8)) * (
        p.y > 0.37
    )  # the lighthouse is white too
    sky *= 1 - smooth(1.28, 1.34, p.x) * smooth(0.52, 0.55, p.y)
    sky = gaussian_filter(sky, 0.8)
    sea = (
        smooth(0.575, 0.581, p.y)
        * (1 - smooth(1.52, 1.62, p.x + 0.55 * (p.y - 0.62)))
        * (1 - smooth(0.9, 1.0, p.y - 0.30 * np.clip(1.28 - p.x, 0, 1) + 0.0) * smooth(1.0, 1.12, p.x))
    )
    return dict(sky=sky, disc=disc, sea=sea, land=np.clip(1 - sky - disc, 0, 1))


def night_masks():
    p = Plate(NIGHT)
    a, L = p.a, p.light
    above = 1 - smooth(0.624, 0.630, p.y)
    disc = p.reach(*MOON, 0.0815, 30)
    # Down every column the sky only grows lighter. Where it stops doing so, the land begins.
    cols = np.arange(p.w) / p.h
    soft = gaussian_filter(L, 1.5)
    hope = np.interp(
        cols,
        [
            0.60,
            0.66,
            0.70,
            0.80,
            0.90,
            1.0,
            1.10,
            1.21,
            1.30,
            1.416,
            1.43,
            1.47,
            1.53,
            1.60,
            1.66,
            1.72,
            1.777,
        ],
        [
            0.627,
            0.60,
            0.585,
            0.545,
            0.525,
            0.52,
            0.495,
            0.472,
            0.465,
            0.445,
            0.43,
            0.425,
            0.37,
            0.37,
            0.372,
            0.362,
            0.352,
        ],
    )
    above_hope = p.y < hope[None, :]
    seen = np.where(above_hope, 0, soft)
    best = np.maximum.accumulate(seen, 0)
    stop = ~above_hope & ((soft < best - 0.02) | (soft > np.where(above_hope, 9, best) + 1) | (p.y > 0.627))
    first = np.where(stop.any(0), stop.argmax(0), int(0.627 * p.h))
    first = np.minimum(first, int(0.627 * p.h))
    first[cols < 0.60] = int(0.627 * p.h)
    calm = median_filter(first, 9)
    first = np.where(np.abs(first - calm) > 9, calm, first)
    lit = np.abs(cols - 1.5575) < 0.052
    first = np.where(lit, np.interp(cols, cols[~lit], first[~lit]), first)
    sky = gaussian_filter((np.arange(p.h)[:, None] < first[None, :] - 1).astype(float), 0.9) * above
    # between the pines: paper is bluer and paler than needles
    b_, g_ = a[..., 2], a[..., 1]
    gap = (
        smooth(0.285, 0.335, gaussian_filter(b_, 0.5))
        * smooth(0.07, 0.10, gaussian_filter(b_ - g_, 0.8))
        * smooth(1.30, 1.33, p.x)
        * (p.y < np.minimum(first / p.h + 0.075, 0.455)[None, :])
    )
    sky = np.maximum(sky, gap * above)
    # the tower tapers, and a small roof closes it
    shape = [
        (1.5575, 0.3725),
        (1.5655, 0.386),
        (1.5655, 0.400),
        (1.5665, 0.4025),
        (1.5655, 0.405),
        (1.5685, 0.447),
        (1.5465, 0.447),
        (1.5495, 0.405),
        (1.5485, 0.4025),
        (1.5495, 0.400),
        (1.5495, 0.386),
    ]
    tower = gaussian_filter(
        Path(shape).contains_points(np.c_[p.x.ravel(), p.y.ravel()]).reshape(p.h, p.w).astype(float), 0.7
    )
    sky *= (1 - tower) * (1 - disc)
    sea = smooth(0.630, 0.636, p.y) * (1 - smooth(1.50, 1.62, p.x + 0.6 * (p.y - 0.68)))
    return dict(sky=sky, disc=disc, sea=sea, land=np.clip(1 - sky - disc, 0, 1))


def sails(p, hull, cloth, y, share=1):
    for x, s in ((0.79, 1), (0.872, 0.62)):
        p.cut(
            lambda pen, k: [
                pen.polygon([((x + a * s) * k, (y + b * s) * k) for a, b in tri], fill=255)
                for tri in (
                    ((0, -0.030), (0, -0.004), (0.0135, -0.004)),
                    ((-0.0015, -0.025), (-0.0015, -0.004), (-0.009, -0.004)),
                )
            ],
            cloth,
            share,
        )
        p.cut(
            lambda pen, k: pen.polygon(
                [
                    ((x + a * s) * k, (y + b * s) * k)
                    for a, b in ((-0.0105, -0.0028), (0.0145, -0.0028), (0.011, 0.0015), (-0.0075, 0.0015))
                ],
                fill=255,
            ),
            hull,
            share,
        )
        p.cut(
            lambda pen, k: [
                pen.line(
                    [
                        ((x - 0.008 * s) * k, (y + 0.0045 + i * 0.0035) * k),
                        ((x + (0.010 - 0.002 * i) * s) * k, (y + 0.0045 + i * 0.0035) * k),
                    ],
                    fill=int(190 - 50 * i),
                    width=max(1, int(0.0011 * k)),
                )
                for i in range(3)
            ],
            cloth,
            share * 0.6,
        )


def sheen(p, m, colour, dark, amount):
    n = p.rng.normal(size=(p.h, p.w))
    3 + 9 * 1
    n = gaussian_filter(n, (0.7, 7))
    n /= n.std()
    p.mix(rgb(dark), smooth(1.0, 1.9, n) * m["sea"] * amount * 0.5)
    n = gaussian_filter(p.rng.normal(size=(p.h, p.w)), (0.6, 6))
    n /= n.std()
    p.mix(rgb(colour), smooth(1.25, 2.1, n) * m["sea"] * amount * 0.55)


def road(p, m, x, colour, amount, y0=0.58, w0=0.05, w1=0.11):
    n = gaussian_filter(p.rng.normal(size=(p.h, p.w)), (0.8, 5))
    n /= n.std()
    w = w0 + (w1 - w0) * np.clip((p.y - y0) / (1 - y0), 0, 1)
    near = np.exp(-(((p.x - x * p.wide) / w) ** 2)) * np.clip(1.15 - (p.y - y0) * 1.2, 0, 1)
    return p.glow(rgb(colour), smooth(0.55, 1.5, n) * near * m["sea"] * amount)


def spray(p, n, seed, box):
    r = np.random.default_rng(seed)
    return [
        (
            (box[0] + r.random() * (box[1] - box[0])) / 1.7768,
            box[2] + r.random() * (box[3] - box[2]),
            0.5 + r.random(),
        )
        for _ in range(n)
    ]


def clouds(p, m, list_, under, lit, share):
    p.cut(
        lambda pen, k: [
            pen.ellipse([(x - w) * k, (y - h) * k, (x + w) * k, (y + h) * k], fill=255)
            for x, y, w, h in list_
        ],
        under,
        share,
        0.0018,
        m["sky"],
    )
    p.cut(
        lambda pen, k: [
            pen.line(
                [((x - w * 0.8) * k, (y + h * 0.8) * k), ((x + w * 0.7) * k, (y + h * 0.8) * k)],
                fill=255,
                width=int(0.0017 * k),
            )
            for x, y, w, h in list_
        ],
        lit,
        share,
        0.0007,
        m["sky"],
    )


def morning():
    p, m = Plate(DAY), day_masks()
    p.sky(
        m["sky"],
        [(0, "#b9dbe2"), (0.16, "#d6e6df"), (0.34, "#f4ecd6"), (0.5, "#fbe6c8"), (0.575, "#fbdcba")],
        side="#ffe2bc",
        side_at=(*SUN, 0.36),
        keep=0.75,
    )
    p.mix(rgb("#f4512c"), m["disc"] * 0.6)
    p.glow(rgb("#ffcf8a"), p.reach(*SUN, 0.24, 1.4) * 0.055 * (1 - m["disc"]))
    p.rims(*SUN, rgb("#ffe2b0"), 0.4, where=m["land"] * (1 - m["sea"]))
    sheen(p, m, "#cfeaf0", "#155e96", 0.55)
    road(p, m, 0.737, "#ffc98d", 0.35)
    sails(p, "#3b3b45", "#fff8ea", 0.577)
    for y, h, s, l, r in (
        (0.545, 0.018, 0.5, 0.36, 0.62),
        (0.47, 0.016, 0.28, 0.56, 0.9),
        (0.565, 0.012, 0.55, 0.50, 0.84),
    ):
        p.veil(y, h, "#fdf0dc", s, l, r, m["land"] * (1 - m["sea"]))
    p.motes(spray(p, 30, 2, (0.9, 1.35, 0.80, 0.88)), "#ffffff", 0.0013, 0.45)
    p.motes(spray(p, 12, 5, (1.5, 1.76, 0.5, 0.95)), "#fff6d8", 0.0012, 0.5)
    return p


def golden():
    p, m = Plate(DAY), day_masks()
    land = m["land"] * (1 - m["sea"])
    p.inks(
        [
            (0, "#1f1b33"),
            (0.14, "#2e3044"),
            (0.3, "#4c4a5c"),
            (0.46, "#8a6a6a"),
            (0.62, "#c6917c"),
            (0.78, "#f2c094"),
            (0.92, "#ffe3b4"),
            (1, "#fff4d8"),
        ],
        keep=0.68,
        where=land,
    )
    p.inks(
        [
            (0, "#152544"),
            (0.18, "#1f3a62"),
            (0.32, "#3b5580"),
            (0.46, "#75708f"),
            (0.6, "#c48e86"),
            (0.76, "#f6bf8c"),
            (0.92, "#ffe6b8"),
            (1, "#fff6df"),
        ],
        keep=0.5,
        where=m["sea"],
    )
    p.sky(
        m["sky"],
        [(0, "#e2bdb6"), (0.15, "#f1c8ae"), (0.33, "#fdd6a9"), (0.49, "#ffc994"), (0.577, "#ffb47c")],
        side="#ff9f5e",
        side_at=(*SUN, 0.42),
        keep=0.45,
    )
    clouds(
        p,
        m,
        (
            (1.12, 0.415, 0.2, 0.006),
            (1.47, 0.24, 0.15, 0.006),
            (1.62, 0.2, 0.16, 0.007),
            (1.2, 0.455, 0.13, 0.005),
            (0.98, 0.5, 0.12, 0.004),
            (1.66, 0.275, 0.1, 0.005),
        ),
        "#f07f5f",
        "#ffe7ad",
        0.66,
    )
    p.mix(rgb("#ff7a33"), m["disc"] * 0.85)
    p.glow(rgb("#ff9a4a"), p.reach(*SUN, 0.34, 1.5) * 0.30 * (1 - m["disc"]))
    p.rims(*SUN, rgb("#ffbf70"), 0.9, where=land)
    sheen(p, m, "#ffcf96", "#2c3f6c", 0.6)
    road(p, m, 0.737, "#ffb050", 1.0, w0=0.07, w1=0.16)
    sails(p, "#33263a", "#ffdcae", 0.577)
    for y, h, s, l, r in (
        (0.545, 0.018, 0.45, 0.36, 0.62),
        (0.47, 0.016, 0.26, 0.56, 0.9),
        (0.565, 0.012, 0.5, 0.50, 0.84),
    ):
        p.veil(y, h, "#ffcfa0", s, l, r, land)
    p.motes(spray(p, 34, 2, (0.9, 1.35, 0.80, 0.88)), "#ffe0a8", 0.0013, 0.6)
    p.motes(spray(p, 18, 5, (1.5, 1.76, 0.5, 0.95)), "#ffe39a", 0.0013, 0.7)
    return p


def seas(p, m):
    r = np.random.default_rng(4)
    n = gaussian_filter(r.normal(size=(p.h, p.w)), p.h * 0.014)
    n /= n.std()
    k = gaussian_filter(r.normal(size=(p.h, p.w)), p.h * 0.004)
    k /= k.std()
    lean = (p.x - MOON[0] * p.wide) * -6 + (p.y - MOON[1]) * -4
    p.mix(rgb("#b9b3a2"), smooth(0.1, 1.3, n + 0.35 * k + lean) * 0.42 * m["disc"])
    p.mix(rgb("#fffdf2"), smooth(1.1, 1.9, -n + 0.3 * k - lean) * 0.5 * m["disc"])


LAMP = (1.5565 / 1.7768, 0.393)


def beam(p, m, colour, amount):
    x0, y0 = LAMP[0] * p.wide, LAMP[1]
    dx, dy = p.x - x0, p.y - y0
    far = np.hypot(dx, dy)
    ang = np.arctan2(dy, dx)
    for at, wide, s in ((np.pi + 0.10, 0.052, 1.0), (-0.12, 0.05, 0.55)):
        d = np.angle(np.exp(1j * (ang - at)))
        core = np.exp(-((d / wide) ** 2)) * np.exp(-((far / 0.52) ** 1.5)) * smooth(0.006, 0.03, far)
        p.glow(rgb(colour), core * amount * s * np.maximum(m["sky"], 0.35 * (1 - m["sea"])))
    p.glow(rgb("#ffcf7e"), p.reach(*LAMP, 0.05, 1.3) * 0.55)
    p.glow(rgb("#fff0c0"), p.reach(*LAMP, 0.009, 2) * 0.9)


def evening():
    p, m = Plate(NIGHT), night_masks()
    land = m["land"] * (1 - m["sea"])
    p.inks(
        [
            (0, "#10132a"),
            (0.07, "#1d2039"),
            (0.16, "#333350"),
            (0.27, "#55486a"),
            (0.4, "#8c6a7e"),
            (0.56, "#c69690"),
            (0.78, "#f5d3b4"),
            (1, "#fff3dc"),
        ],
        keep=0.66,
        where=land,
    )
    p.inks(
        [
            (0, "#121a38"),
            (0.08, "#1d2748"),
            (0.17, "#323a63"),
            (0.28, "#5a517a"),
            (0.42, "#9a7488"),
            (0.6, "#dba392"),
            (0.8, "#fbdcb9"),
            (1, "#fff5e2"),
        ],
        keep=0.45,
        where=m["sea"],
    )
    p.sky(
        m["sky"],
        [(0, "#1f2044"), (0.2, "#2f2a50"), (0.38, "#493658"), (0.52, "#694459"), (0.63, "#96585f")],
        side="#ec9a6c",
        side_at=(0.66, 0.62, 0.34),
        keep=0.35,
    )
    clouds(
        p,
        m,
        (
            (1.05, 0.50, 0.2, 0.006),
            (1.24, 0.445, 0.13, 0.005),
            (1.66, 0.20, 0.13, 0.006),
            (0.86, 0.555, 0.12, 0.004),
            (1.5, 0.27, 0.1, 0.005),
        ),
        "#e08468",
        "#ffd7a6",
        0.55,
    )
    p.mix(rgb("#f8dcc0"), m["disc"] * 0.45)
    p.glow(rgb("#f2b592"), p.reach(*MOON, 0.2, 1.3) * 0.18 * (1 - m["disc"]))
    p.rims(0.66, 0.6, rgb("#f0a078"), 0.4, where=land)
    sheen(p, m, "#e8b09c", "#1c2447", 0.5)
    road(p, m, 0.741, "#ffbd86", 0.55, 0.63)
    sails(p, "#1b1a34", "#e9bfa8", 0.632, 0.9)
    p.motes([(0.79 / 1.7768, 0.622, 1), (0.872 / 1.7768, 0.626, 0.6)], "#ffcf80", 0.0010, 1)
    for y, h, s, l, r in (
        (0.60, 0.02, 0.42, 0.33, 0.66),
        (0.52, 0.016, 0.22, 0.60, 0.95),
        (0.617, 0.012, 0.4, 0.44, 0.84),
    ):
        p.veil(y, h, "#b88a97", s, l, r, land)
    seas(p, m)
    beam(p, m, "#ffdcae", 0.30)
    p.stars(m["sky"], 20)
    p.motes([(0.574, 0.15, 1.5)], "#fff1d6", 0.0021, 1)
    return p


def night():
    p, m = Plate(NIGHT), night_masks()
    land = m["land"] * (1 - m["sea"])
    p.inks(
        [
            (0, "#050c1c"),
            (0.07, "#0e1c34"),
            (0.16, "#1c3350"),
            (0.28, "#37536f"),
            (0.42, "#668195"),
            (0.6, "#aac0c6"),
            (0.8, "#ebeedd"),
            (1, "#fffbec"),
        ],
        keep=0.8,
        where=land,
    )
    p.inks(
        [
            (0, "#05102a"),
            (0.08, "#0c1d40"),
            (0.18, "#1b3560"),
            (0.3, "#3c5c86"),
            (0.45, "#7791ac"),
            (0.62, "#bccbd0"),
            (0.82, "#f1f0dc"),
            (1, "#fffbec"),
        ],
        keep=0.5,
        where=m["sea"],
    )
    p.sky(
        m["sky"],
        [(0, "#050f28"), (0.22, "#0b1b3a"), (0.4, "#13264a"), (0.52, "#234067"), (0.63, "#456589")],
        side="#33527a",
        side_at=(*MOON, 0.4),
        keep=0.15,
    )
    p.glow(rgb("#d6dff0"), p.reach(*MOON, 0.22, 1.2) * 0.15 * (1 - m["disc"]))
    p.stars(
        m["sky"] * (1 - p.reach(*MOON, 0.16, 3)) * (1 - p.reach(*LAMP, 0.14, 3)), 300, band=(0.02, 0.22, 0.12)
    )
    p.rims(*MOON, rgb("#b8cde6"), 0.4, where=land)
    sheen(p, m, "#a9c4dc", "#071634", 0.5)
    road(p, m, 0.741, "#f4efd6", 0.7, 0.63)
    sails(p, "#07122a", "#b9cbdc", 0.632, 0.9)
    p.motes([(0.79 / 1.7768, 0.622, 1), (0.872 / 1.7768, 0.626, 0.6)], "#ffcf80", 0.0011, 1)
    for y, h, s, l, r in (
        (0.60, 0.02, 0.36, 0.33, 0.66),
        (0.52, 0.016, 0.2, 0.60, 0.95),
        (0.617, 0.012, 0.34, 0.44, 0.84),
    ):
        p.veil(y, h, "#6f8cac", s, l, r, land)
    seas(p, m)
    beam(p, m, "#e9ecec", 0.24)
    p.motes(spray(p, 10, 9, (1.35, 1.76, 0.72, 0.97)), "#f2dd74", 0.0016, 0.8)
    return p
