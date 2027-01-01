"""Love letter. One morning in two shapes, and every other hour inked from it."""

import cv2
from matte import TALL, WIDE, across, matte
from press import MASTERS, Image, Plate, gaussian_filter, linear, np, read, rgb, screenwise, smooth, sobel
from scipy.ndimage import binary_fill_holes, median_filter


def widened():
    """More open sky on the left for the words, and a second clump of flowers from the other study."""
    W2, W1, ADD = MASTERS / "letter-wide.webp", MASTERS / "letter-garden.webp", 240
    a = np.asarray(read(W2)) / 255.0
    h, w = a.shape[:2]
    out = np.concatenate([a[:, 1 : ADD + 1][:, ::-1], a], 1)
    # clumps from the other study, so nothing is seen twice
    f, _ = matte(W1, dict(solid=[], water=[], clear=[((0, 0.55, 0.36, 1), 0.02, 0.66)]))
    b = np.asarray(read(W1)) / 255.0
    n = ADD + 70
    clump, al = b[:, :n], f[:, :n].copy()
    al[: int(0.66 * h)] = 0
    al *= np.clip((n - np.arange(n)) / 60, 0, 1)[None, :]
    own, _ = matte(W2, dict(solid=[], water=[], clear=[]))
    guard = np.zeros((h, n))
    guard[:, ADD:] = own[:, : n - ADD] * (np.arange(h)[:, None] > 0.6 * h)
    al *= 1 - guard
    out[:, :n] = out[:, :n] * (1 - al[..., None]) + clump * al[..., None]
    return (out * 255).round().astype("uint8")


LAY = dict(
    tall=dict(
        src=MASTERS / "letter-tall.webp",
        mat=TALL,
        width=1040,
        sun=(0.5805, 0.3955),
        r=0.0205,
        shore=0.5035,
        ridge=0.385,
        lamp=(0.545, 0.6415),
        hut=(0.5225, 0.4945),
        birds=[
            (0.163, 0.533, 0.208, 0.5555),
            (0.19, 0.553, 0.25, 0.58),
            (0.19, 0.47, 0.235, 0.50),
            (0.30, 0.585, 0.38, 0.62),
            (0.375, 0.625, 0.455, 0.665),
        ],
    )
)


def _x(x):
    return (x * 1344 + 240) / 1584


LAY["wide"] = dict(
    src=None,
    mat=WIDE,
    width=1886,
    sun=(_x(0.5565), 0.3565),
    r=0.029,
    shore=0.5015,
    ridge=0.315,
    lamp=(_x(0.7135) * 1584 / 756, 0.694),
    hut=(_x(0.774) * 1584 / 756, 0.496),
    birds=[
        across(*b)
        for b in (
            (0.285, 0.455, 0.32, 0.50),
            (0.32, 0.485, 0.36, 0.525),
            (0.365, 0.512, 0.41, 0.56),
            (0.408, 0.55, 0.445, 0.588),
            (0.45, 0.57, 0.482, 0.61),
            (0.494, 0.61, 0.526, 0.645),
            (0.55, 0.625, 0.582, 0.665),
            (0.523, 0.655, 0.558, 0.69),
        )
    ],
)


def load(name):
    L = LAY[name]
    src = widened() if name == "wide" else L["src"]
    f, _ = matte(src, L["mat"])
    p = Plate(src, L["width"])
    front = (
        np.asarray(Image.fromarray((f * 255).astype("uint8")).resize((p.w, p.h), Image.LANCZOS)).astype(float)
        / 255
    )
    return L, p, front


def without_birds(p, L, front):
    """The pages and birds belong to the day. At dusk the paper behind them is bare again."""
    im = (np.clip(p.a, 0, 1) * 255).astype("uint8")
    m = np.zeros((p.h, p.w), np.uint8)
    for x0, y0, x1, y1 in L["birds"]:
        b = np.zeros_like(m)
        b[int(y0 * p.h) : int(y1 * p.h), int(x0 * p.w) : int(x1 * p.w)] = 1
        soft = gaussian_filter(p.light, 0.6)
        line = (
            (median_filter(soft[::2, ::2], 15).repeat(2, 0).repeat(2, 1)[: p.h, : p.w] - soft > 0.045)
            & (b == 1)
        ).astype("uint8")
        line = cv2.morphologyEx(line, cv2.MORPH_CLOSE, cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (7, 7)))
        line = binary_fill_holes(line).astype("uint8")
        n, lab, st, _ = cv2.connectedComponentsWithStats(line)
        if n > 1:
            big = max([st[i, 4] for i in range(1, n) if st[i, 2] < 0.085 * p.h], default=0)
            for i in range(1, n):
                if st[i, 4] >= max(30, 0.3 * big) and st[i, 2] < 0.085 * p.h:
                    m[lab == i] = 1
    m &= cv2.dilate((p.light > 0.76).astype("uint8"), cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (5, 5)))
    m = cv2.morphologyEx(m, cv2.MORPH_OPEN, np.ones((2, 2)))
    wide = cv2.dilate(m, np.ones((3, 3)))
    pages = (gaussian_filter(m.astype(float), 0.8)[..., None], p.a.copy())
    p.a = cv2.inpaint(im, wide * 255, 4, cv2.INPAINT_TELEA).astype(float) / 255
    return p, front * (1 - wide), pages


def ambient(p, colour, where):
    """What stands in front keeps its own colours and only receives another light."""
    lin = (
        linear(p.a) * linear(np.asarray(colour)) if not isinstance(colour, tuple) else linear(p.a) * colour[0]
    )
    return lin


def lantern(p, L, hot):
    x, y = L["lamp"]
    w, h = 0.0098, 0.0235
    p.cut(
        lambda pen, k: pen.ellipse(
            [(x - w * 1.5) * k, (y - 0.004) * k, (x + w * 1.5) * k, (y + 0.005) * k], fill=255
        ),
        "#0c0a14",
        0.55,
        0.0008,
    )
    body = lambda pen, k: pen.rounded_rectangle(
        [(x - w) * k, (y - h) * k, (x + w) * k, y * k], radius=0.0045 * k, fill=255
    )
    p.cut(body, "#ffb95c")
    inner = np.exp(-(((p.x - x) / (w * 0.75)) ** 2 + ((p.y - y + h * 0.42) / (h * 0.42)) ** 2))
    p.a.copy()
    p.cut(body, "#fff0c2", where=inner)

    def frame(pen, k):
        for yy, t in ((y - h - 0.0004, 0.0026), (y - 0.0004, 0.0026)):
            pen.rounded_rectangle(
                [(x - w * 1.06) * k, (yy - t / 2) * k, (x + w * 1.06) * k, (yy + t / 2) * k],
                radius=0.001 * k,
                fill=255,
            )
        for i in range(1, 5):
            pen.line(
                [((x - w) * k, (y - h * i / 5) * k), ((x + w) * k, (y - h * i / 5) * k)],
                fill=120,
                width=max(1, int(0.0007 * k)),
            )
        pen.arc(
            [(x - w * 0.7) * k, (y - h - 0.0105) * k, (x + w * 0.7) * k, (y - h + 0.0085) * k],
            180,
            360,
            fill=255,
            width=int(0.0011 * k),
        )

    p.cut(frame, "#2a1a1c")
    p.glow(rgb("#ffb257"), p.reach(x / p.wide, y - h * 0.5, 0.052, 1.25) * 0.5 * hot)


def dark(name, sky, water, cool, rim, moon, warm, stars, band, fog, hills, glow, bugs, heat, paper):
    L, p, front = load(name)
    p, front, pages = without_birds(p, L, front)
    day = p.a.copy()
    lum = p.light
    sx, sy = L["sun"]
    _x, _y = sx, sy
    sx /= 1
    disc_r = L["r"] * 1.75
    Xs = sx
    X = sx * p.wide
    above = 1 - smooth(L["shore"] - 0.004, L["shore"] + 0.005, p.y)
    back = 1 - front
    # hills: how much darker than the sky at the same height
    line = np.array(
        [np.percentile(lum[i][front[i] < 0.1], 93) if (front[i] < 0.1).any() else 0.8 for i in range(p.h)]
    )
    line = gaussian_filter(line, 12)
    hill = smooth(0.03, 0.20, line[:, None] - gaussian_filter(lum, 0.8)) * above
    hue = smooth(0.0, 0.07, 0.125 - gaussian_filter(day[..., 0] - day[..., 2], 1.2))
    hill = np.maximum(hill, hue * above) * smooth(L["ridge"] - 0.02, L["ridge"] + 0.01, p.y)
    hill = np.where(p.reach(Xs, sy, L["r"] * 1.5, 8) > 0.3, 0, hill)
    # the old sky, then the ridges laid over it from far to near
    p.a = np.zeros_like(p.a)
    p.sky(np.ones((p.h, p.w)), sky[0], side=sky[1], side_at=(Xs, sky[2], sky[3]))
    depth = smooth(0.08, 0.42, line[:, None] - gaussian_filter(lum, 0.8))[..., None]
    ridge = (
        rgb(hills[0]) * (1 - depth) + rgb(hills[1]) * depth + (lum - gaussian_filter(lum, 6))[..., None] * 0.5
    )
    under = np.maximum.accumulate(smooth(0.35, 0.8, gaussian_filter(hill * (front < 0.2), 3)), 0)
    under = gaussian_filter(under, 4) * (1 - hill) * above * (1 - p.reach(Xs, sy, L["r"] * 3, 4))
    p.mix(rgb(fog[0]), under * 0.62)
    p.a = p.a * (1 - hill[..., None] * 0.94) + ridge * hill[..., None] * 0.94
    if stars:
        p.stars(above * back * (1 - hill) * (1 - p.reach(Xs, sy, disc_r * 2.2, 3)), stars, band=band)
    if band is None:
        p.motes([(0.17, 0.30 if p.h > p.w else 0.17, 1.5)], "#fff1d6", 0.0017, 1)
    # the water: old lights and darks, new inks, the road of the disc kept as the brightest cut
    q = Plate.__new__(Plate)
    q.__dict__.update(p.__dict__)
    q.a = day.copy()
    q.inks(water, keep=0.16)
    smooth(0, 0.05, p.y - L["shore"])
    wet = 1 - above
    p.a = p.a * above[..., None] + q.a * (1 - above)[..., None]
    smooth(0, 0.16, p.y - L["shore"])
    p.mix(rgb(fog[0]), np.exp(-(((p.y - L["shore"]) / 0.022) ** 2)) * fog[1] * back)
    for yy, hh, s_, l, r_ in (
        (L["shore"] - 0.035, 0.02, 0.5, -0.2, 0.75),
        (L["shore"] - 0.012, 0.014, 0.6, 0.25, 1.3),
        (L["shore"] + 0.045, 0.016, 0.35, -0.2, 0.55),
    ):
        p.veil(yy, hh, fog[0], s_ * fog[1] * 1.2, l, r_, back)
    # the disc
    d = np.hypot(p.x - X, p.y - sy)
    disc = 1 - smooth(disc_r - 0.0012, disc_r + 0.0012, d)
    p.glow(
        rgb(moon[1]),
        (np.exp(-((d / 0.10) ** 1.1)) * 0.34 + np.exp(-((d / 0.32) ** 1.4)) * 0.12)
        * moon[2]
        * (1 - disc)
        * above,
    )
    p.mix(rgb(moon[0]), disc * (1 - hill))
    r = np.random.default_rng(4)
    n = gaussian_filter(r.normal(size=(p.h, p.w)), p.h * 0.006)
    n /= n.std()
    k = gaussian_filter(r.normal(size=(p.h, p.w)), p.h * 0.002)
    k /= k.std()
    p.mix(rgb(moon[3]), smooth(0.2, 1.2, n + 0.3 * k - (p.x - X) * 22) * 0.38 * disc * (1 - hill))
    n = gaussian_filter(p.rng.normal(size=(p.h, p.w)), (0.8, 5))
    n /= n.std()
    wr = 0.014 + 0.085 * np.clip((p.y - L["shore"]) / 0.4, 0, 1)
    p.glow(
        rgb(moon[1]),
        smooth(0.7, 1.6, n)
        * np.exp(-(((p.x - X) / wr) ** 2))
        * wet
        * back
        * np.clip(1 - (p.y - L["shore"]) * 2.0, 0, 1)
        * glow,
    )
    # what stands in front, in the light of the hour and of the lamp
    lx, ly = L["lamp"]
    far = np.hypot(p.x - lx, p.y - (ly - 0.014))
    lamp = (1 / (1 + (far / 0.045) ** 2)) * np.exp(-far / 0.30)
    lin = linear(day)
    cool = np.array(cool)
    up = np.clip(1 - (p.y - 0.1) * 0.35, 0.55, 1)[..., None]
    f = lin * cool * up + lin * np.array([1.0, 0.50, 0.17]) * (lamp * heat)[..., None]
    f = screenwise(f)
    g = gaussian_filter(lum, 1.0)
    gx, gy = sobel(g, 1), sobel(g, 0)
    dx, dy = X - p.x, sy - p.y
    dd = np.hypot(dx, dy) + 1e-6
    edge = gaussian_filter(smooth(0.06, 0.55, (gx * dx + gy * dy) / dd) * front, 0.6) * np.exp(-dd / 0.55)
    f = screenwise(linear(f) + linear(rgb(rim)) * (edge * 0.55)[..., None])
    p.a = p.a * (1 - front[..., None]) + f * front[..., None]
    al, ink = pages
    p.a = (
        p.a * (1 - al)
        + screenwise(
            linear(ink) * np.array(paper)
            + linear(ink) * np.array([1.0, 0.5, 0.17]) * (lamp * heat * 0.6)[..., None]
        )
        * al
    )
    # warm strokes under the landing, and the lamp itself
    n = gaussian_filter(p.rng.normal(size=(p.h, p.w)), (0.8, 4))
    n /= n.std()
    p.glow(
        rgb("#ffa94e"),
        smooth(0.35, 1.4, n)
        * np.exp(-(((p.x - lx + 0.03) / 0.04) ** 2))
        * np.exp(-(((p.y - ly - 0.10) / 0.055) ** 2))
        * wet
        * back
        * 0.55
        * heat
        / 1.6,
    )
    lantern(p, L, 1)
    hx, hy = L["hut"]
    p.motes([(hx / p.wide, hy, 1)], "#ffb55a", 0.0016, 1)
    rr = np.random.default_rng(9)
    p.motes(
        [(rr.random(), 0.76 + rr.random() * 0.2, 0.6 + rr.random() * 0.8) for _ in range(bugs)],
        "#f6de7e",
        0.0021,
        0.9,
    )
    return p


def evening(name):
    return dark(
        name,
        (
            [(0, "#2a2145"), (0.16, "#3a2c55"), (0.30, "#5a3e64"), (0.40, "#8a5568"), (0.505, "#d08a72")],
            "#f0a47a",
            0.47,
            0.24,
        ),
        [
            (0.2, "#1a1a38"),
            (0.45, "#2b2a50"),
            (0.62, "#453c68"),
            (0.74, "#6a5078"),
            (0.84, "#96677f"),
            (0.92, "#cf8f84"),
            (1, "#ffd9ae"),
        ],
        (0.20, 0.165, 0.30),
        "#f3a98a",
        ("#fbe3c9", "#f4b48e", 1, "#e2b9a2"),
        None,
        14,
        None,
        ("#b98da0", 0.55),
        ("#8b6280", "#3b3156"),
        0.55,
        5,
        1.7,
        (0.78, 0.58, 0.66),
    )


def night(name):
    return dark(
        name,
        ([(0, "#080c22"), (0.18, "#0f1533"), (0.34, "#1b2249"), (0.505, "#3a4273")], "#414c80", 0.42, 0.26),
        [
            (0.2, "#060a1c"),
            (0.45, "#0c1230"),
            (0.62, "#161e44"),
            (0.74, "#222d5a"),
            (0.84, "#36437a"),
            (0.92, "#6f7fb4"),
            (1, "#f6eed8"),
        ],
        (0.085, 0.10, 0.235),
        "#aebbe8",
        ("#fdf3da", "#cfd6f2", 1, "#c9c3b8"),
        None,
        230,
        (0.02, 0.25, 0.10),
        ("#5d6a9e", 0.5),
        ("#2c3663", "#111936"),
        0.9,
        16,
        1.5,
        (0.42, 0.47, 0.68),
    )


def light(name, sky, side, discs, ramp, front_light, rimc, extra):
    L, p, front = load(name)
    Xs, sy = L["sun"]
    X = Xs * p.wide
    back = 1 - front
    day = p.a.copy()
    lum = p.light
    above = 1 - smooth(L["shore"] - 0.002, L["shore"] + 0.002, p.y)
    d = np.hypot(p.x - X, p.y - sy)
    disc = 1 - smooth(L["r"] * 1.12 - 0.001, L["r"] * 1.12 + 0.001, d)
    if ramp:
        bloom = (
            smooth(0.035, 0.075, gaussian_filter((day[..., 0] + day[..., 2]) / 2 - day[..., 1], 1))
            * (p.y < L["ridge"] + 0.04)
            * (p.x > 0.3 * p.wide)
        )
        p.inks(ramp[0], keep=ramp[1], where=back * (1 - bloom))
        p.a = p.a * (1 - (bloom * back * 0.25)[..., None]) + rgb("#ffb783") * (bloom * back * 0.25)[..., None]
    far = np.exp(-((d / side[1]) ** 1.5))
    p.glow(rgb(side[0]), far * side[2] * (1 - disc))
    p.mix(rgb(discs[0]), disc * back)
    p.glow(rgb(discs[1]), np.exp(-((d / 0.055) ** 1.2)) * discs[2] * (1 - disc))
    f = screenwise(linear(day) * np.array(front_light))
    g = gaussian_filter(lum, 1.0)
    gx, gy = sobel(g, 1), sobel(g, 0)
    dx, dy = X - p.x, sy - p.y
    dd = np.hypot(dx, dy) + 1e-6
    edge = gaussian_filter(smooth(0.05, 0.5, (gx * dx + gy * dy) / dd) * front, 0.6) * np.exp(-dd / 0.6)
    f = screenwise(
        linear(f) + linear(rgb(rimc)) * (edge * extra["rim"])[..., None] + linear(np.ones(3) * rgb(rimc)) * 0
    )
    p.a = p.a * (1 - front[..., None]) + f * front[..., None]
    n = gaussian_filter(p.rng.normal(size=(p.h, p.w)), (0.8, 5))
    n /= n.std()
    wr = 0.016 + 0.10 * np.clip((p.y - L["shore"]) / 0.4, 0, 1)
    if ramp:
        q = Plate.__new__(Plate)
        q.__dict__.update(p.__dict__)
        q.a = day.copy()
        q, _, (al, ink) = without_birds(q, L, front.copy())
        p.a = p.a * (1 - al) + np.clip(ink * np.array([1.06, 1.0, 0.90]), 0, 1) * al
    p.glow(
        rgb(discs[1]),
        smooth(0.7, 1.6, n)
        * np.exp(-(((p.x - X) / wr) ** 2))
        * (1 - above)
        * back
        * np.clip(1 - (p.y - L["shore"]) * 1.9, 0, 1)
        * extra["road"],
    )
    rr = np.random.default_rng(6)
    p.motes(
        [(rr.random(), 0.55 + rr.random() * 0.42, 0.5 + rr.random()) for _ in range(extra["motes"])],
        extra["mote"],
        0.0013,
        0.6,
    )
    return p


def morning(name):
    return light(
        name,
        None,
        ("#ffc9a8", 0.22, 0.06),
        ("#fff3e0", "#ffd2a6", 0.16),
        None,
        (1, 1, 1),
        "#ffe2c4",
        dict(rim=0.18, road=0.25, motes=16, mote="#fff6e0"),
    )


def golden(name):
    return light(
        name,
        None,
        ("#ff9650", 0.34, 0.30),
        ("#fff0c4", "#ffb45e", 0.55),
        (
            [
                (0, "#2a2038"),
                (0.3, "#5b4560"),
                (0.45, "#8d6470"),
                (0.58, "#bd8078"),
                (0.7, "#e2a07e"),
                (0.8, "#f6bd8f"),
                (0.88, "#fdd3a4"),
                (1, "#fff0cd"),
            ],
            0.35,
        ),
        (1.0, 0.80, 0.64),
        "#ffbe6e",
        dict(rim=0.75, road=1.0, motes=34, mote="#ffe09a"),
    )
