"""River valley. Dawn and night were carved line for line alike, so one set of masks serves all hours."""

from press import MASTERS, Plate, gaussian_filter, np, rgb, smooth
from scipy.ndimage import grey_closing

DAY, NIGHT = MASTERS / "river-day.webp", MASTERS / "river-night.webp"
SUN = (0.747, 0.372)
MOON = (0.739, 0.218)


def masks():
    d = Plate(DAY)
    a = d.a
    L = d.light
    warm = a[..., 0] - a[..., 2]
    sky = gaussian_filter(
        smooth(0.78, 0.86, L) * smooth(0.10, 0.16, warm) * (1 - smooth(0.56, 0.66, d.y)), 1.0
    )
    disc = smooth(0.45, 0.6, warm) * d.reach(*SUN, 0.15, 6)
    river = gaussian_filter(
        smooth(0.84, 0.9, gaussian_filter(L, 1.2)) * smooth(0.665, 0.68, d.y) * (1 - smooth(0.95, 0.97, d.y)),
        0.8,
    )
    river *= (1 - smooth(1.55, 1.58, d.x)) * (smooth(0.52, 0.56, d.x))
    # the pale tree beside the house is no water
    river *= 1 - d.reach(0.825, 0.70, 0.05, 6)
    # Without the sun: the whole sky in one piece, for the hours in which the disc stands elsewhere.
    solid = smooth(0.3, 0.7, np.clip(sky + disc, 0, 1))
    near = d.reach(*SUN, 0.165, 14)
    whole = gaussian_filter(
        np.where(near > 0.5, grey_closing(solid, size=(11, 11)), np.clip(sky + disc, 0, 1)), 0.7
    )
    whole = np.maximum(
        whole,
        gaussian_filter(((d.x > 0.9) & (d.x < 1.36) & (d.y > 0.315) & (d.y < 0.402)).astype(float), 2)
        * np.where(d.x > 1.3, (d.y < 0.395), 1),
    )
    return dict(sky=sky, disc=disc, river=river, land=np.clip(1 - sky - disc, 0, 1), whole=whole)


def poly(pts, ox, oy, s, flip=1):
    return [((ox + flip * x * s), (oy + y * s)) for x, y in pts]


DEER = [
    (0, 0),
    (0.1, -0.5),
    (0.02, -0.95),
    (0.3, -1.15),
    (1.0, -1.1),
    (1.25, -1.45),
    (1.32, -1.75),
    (1.2, -2.05),
    (1.28, -2.05),
    (1.38, -1.82),
    (1.5, -2.08),
    (1.56, -2.03),
    (1.47, -1.75),
    (1.72, -1.6),
    (1.7, -1.5),
    (1.45, -1.45),
    (1.3, -0.95),
    (1.28, -0.5),
    (1.34, 0),
    (1.24, 0),
    (1.14, -0.5),
    (1.1, -0.72),
    (0.42, -0.72),
    (0.28, -0.5),
    (0.2, 0),
    (0.1, 0),
    (0.16, -0.45),
]


def details(p, m, ink, wood, lit, water, smoke, ripple):
    lambda q: [(x, y) for x, y in q]

    def deer(pen, k):
        for ox, oy, s, f in ((1.462, 0.797, 0.0098, 1), (1.512, 0.806, 0.0088, -1)):
            pen.polygon([(x * k, y * k) for x, y in poly(DEER, ox, oy, s, f)], fill=255)

    p.cut(deer, wood)
    # the bridge: two hand rails, a deck and posts on one arc
    x0, x1, y0, r = 1.1845, 1.2515, 0.7365, 0.0155
    arc = lambda t, lift: ((x0 + (x1 - x0) * t), y0 - 4 * r * t * (1 - t) - lift)

    def shade(pen, k):
        pts = [arc(t, -0.0045) for t in np.linspace(0.08, 0.92, 24)]
        pen.line([(x * k, (2 * y0 - y + 0.004) * k) for x, y in pts], fill=150, width=int(0.0032 * k))

    p.cut(shade, ink, 0.45, where=m["river"])

    def deck(pen, k):
        pen.line(
            [(x * k, y * k) for x, y in [arc(t, 0) for t in np.linspace(0, 1, 30)]],
            fill=255,
            width=int(0.0036 * k),
        )
        pen.line(
            [(x * k, y * k) for x, y in [arc(t, 0.0098) for t in np.linspace(0, 1, 30)]],
            fill=255,
            width=int(0.0014 * k),
        )
        for t in np.linspace(0, 1, 9):
            a, b = arc(t, 0), arc(t, 0.0112)
            pen.line([(a[0] * k, a[1] * k), (b[0] * k, b[1] * k)], fill=255, width=int(0.0014 * k))
        for t in (0.25, 0.75):
            a = arc(t, 0)
            pen.line([(a[0] * k, a[1] * k), (a[0] * k, (y0 + 0.006) * k)], fill=255, width=int(0.0022 * k))

    p.cut(deck, wood)
    p.cut(
        lambda pen, k: pen.line(
            [(x * k, (y - 0.0022) * k) for x, y in [arc(t, 0) for t in np.linspace(0.04, 0.96, 30)]],
            fill=255,
            width=int(0.0011 * k),
        ),
        lit,
        0.8,
    )
    # a flat boat at the near bank
    bx, by = 1.163, 0.779
    p.cut(
        lambda pen, k: pen.polygon(
            [
                ((bx + x) * k, (by + y) * k)
                for x, y in ((-0.021, -0.0045), (0.021, -0.0055), (0.0165, 0.0025), (-0.0155, 0.003))
            ],
            fill=255,
        ),
        wood,
    )
    p.cut(
        lambda pen, k: pen.line(
            [((bx - 0.0195) * k, (by - 0.0045) * k), ((bx + 0.0195) * k, (by - 0.0055) * k)],
            fill=255,
            width=int(0.0013 * k),
        ),
        lit,
        0.9,
    )
    p.cut(
        lambda pen, k: pen.ellipse(
            [(bx - 0.02) * k, (by + 0.0015) * k, (bx + 0.02) * k, (by + 0.0062) * k], fill=255
        ),
        ink,
        0.3,
        0.0008,
        m["river"],
    )
    # fine cuts of current in the river, closer together far away
    n = p.rng.normal(size=(p.h, p.w))
    n = gaussian_filter(n, (0.7, 8))
    n /= n.std()
    p.mix(rgb(water), smooth(0.75, 1.5, n) * m["river"] * ripple)
    n = p.rng.normal(size=(p.h, p.w))
    n = gaussian_filter(n, (0.6, 6))
    n /= n.std()
    p.mix(rgb(lit), smooth(1.2, 1.9, n) * m["river"] * ripple)
    # smoke of the morning or the evening fire
    if smoke:

        def wisp(pen, k):
            t = np.linspace(0, 1, 40)
            xs = 1.552 - 0.045 * t**1.6 - 0.006 * np.sin(t * 9)
            ys = 0.708 - 0.13 * t
            for i in range(39):
                pen.line(
                    [(xs[i] * k, ys[i] * k), (xs[i + 1] * k, ys[i + 1] * k)],
                    fill=int(200 * (1 - t[i]) ** 1.1),
                    width=int((0.002 + 0.011 * t[i]) * k),
                )

        p.cut(wisp, smoke[0], smoke[1], 0.0022)


def glitter(p, m, x, spread, colour, amount):
    n = p.rng.normal(size=(p.h, p.w))
    n = gaussian_filter(n, (0.7, 4.5))
    n /= n.std()
    near = np.exp(-(((p.x - x * p.wide) / spread) ** 2))
    return p.glow(rgb(colour), smooth(0.9, 1.8, n) * near * m["river"] * amount)


def flies(p, n, seed, box=(0.05, 1.95, 0.80, 0.985)):
    r = np.random.default_rng(seed)
    return [
        (
            (box[0] + r.random() * (box[1] - box[0])) / 2,
            box[2] + r.random() ** 0.8 * (box[3] - box[2]),
            0.6 + r.random() * 0.9,
        )
        for _ in range(n)
    ]


def morning():
    m = masks()
    p = Plate(DAY)
    p.inks(
        [
            (0, "#0d2a26"),
            (0.14, "#1b3f37"),
            (0.3, "#3c6355"),
            (0.45, "#718f7b"),
            (0.6, "#a8b79e"),
            (0.75, "#dbd9b9"),
            (0.88, "#f8ebca"),
            (1, "#fff9ea"),
        ],
        keep=0.86,
        where=m["land"],
    )
    p.sky(
        m["sky"],
        [(0, "#fbe6c6"), (0.25, "#ffeacb"), (0.48, "#ffe7c6"), (0.62, "#fdd9b4")],
        side="#ffd2a0",
        side_at=(*SUN, 0.42),
    )
    p.mix(rgb("#ee5a26"), m["disc"] * 0.8)
    for y, h, s, l, r in (
        (0.555, 0.022, 0.5, 0.1, 0.62),
        (0.632, 0.02, 0.55, 0.0, 0.5),
        (0.668, 0.014, 0.5, 0.38, 0.72),
    ):
        p.veil(y, h, "#fff3dc", s, l, r, m["land"])
    p.rims(*SUN, rgb("#ffdf9c"), 0.42, where=m["land"])
    details(p, m, "#123a33", "#5a3420", "#fff2cf", "#8fb59b", ("#fff6e6", 0.7), 0.55)
    glitter(p, m, 0.66, 0.3, "#ffd9a0", 0.35)
    p.motes(flies(p, 26, 3, (0.05, 1.95, 0.84, 0.97)), "#fff4cf", 0.0011, 0.55)
    return p


def golden():
    m = masks()
    p = Plate(DAY)
    p.inks(
        [
            (0, "#1d1a30"),
            (0.13, "#2a2f40"),
            (0.28, "#474a58"),
            (0.43, "#80646b"),
            (0.57, "#b98479"),
            (0.72, "#eab38a"),
            (0.87, "#ffd9a3"),
            (1, "#fff0cf"),
        ],
        keep=0.66,
        where=m["land"],
    )
    p.sky(
        m["sky"],
        [(0, "#f3c3ad"), (0.16, "#f9cfae"), (0.34, "#ffdcb0"), (0.52, "#ffd29c"), (0.64, "#ffc48b")],
        side="#ffa866",
        side_at=(*SUN, 0.5),
    )

    def clouds(pen, k):
        for x, y, w, h in (
            (1.13, 0.405, 0.17, 0.006),
            (1.27, 0.345, 0.09, 0.005),
            (1.75, 0.235, 0.13, 0.006),
            (1.62, 0.265, 0.1, 0.004),
            (1.02, 0.47, 0.1, 0.004),
            (1.83, 0.29, 0.1, 0.004),
        ):
            pen.ellipse([(x - w) * k, (y - h) * k, (x + w) * k, (y + h) * k], fill=255)

    p.cut(clouds, "#f58a63", 0.62, 0.0016, m["sky"])
    p.cut(
        lambda pen, k: [
            pen.line([((x - w) * k, y * k), ((x + w * 0.8) * k, y * k)], fill=255, width=int(0.0016 * k))
            for x, y, w in ((1.13, 0.41, 0.13), (1.75, 0.2405, 0.1), (1.27, 0.349, 0.06))
        ],
        "#ffeab4",
        0.85,
        0.0006,
        m["sky"],
    )
    p.mix(rgb("#ff8133"), m["disc"] * 0.9)
    for y, h, s, l, r in (
        (0.553, 0.02, 0.42, 0.1, 0.62),
        (0.635, 0.018, 0.4, 0.0, 0.5),
        (0.67, 0.012, 0.4, 0.4, 0.72),
    ):
        p.veil(y, h, "#ffd3a6", s, l, r, m["land"])
    p.rims(*SUN, rgb("#ffbd6c"), 0.85, where=m["land"])
    details(p, m, "#2a2338", "#43241f", "#ffe9b6", "#d98b62", ("#ffdcc0", 0.5), 0.6)
    glitter(p, m, 0.64, 0.34, "#ffb45a", 0.9)
    p.glow(rgb("#ff8f40"), p.reach(*SUN, 0.4, 1.5) * 0.26 * (1 - m["disc"]))
    p.motes(flies(p, 34, 5, (0.1, 1.95, 0.74, 0.95)), "#ffdf95", 0.0012, 0.6)
    return p


def lamp(p, m, amount):
    p.glow(rgb("#ffab4a"), p.reach(0.7775, 0.748, 0.03, 1.6) * 0.42 * amount)
    p.glow(rgb("#ff8a2e"), p.reach(0.772, 0.765, 0.1, 1.5) * 0.10 * amount * m["land"])


def evening():
    m = masks()
    p = Plate(NIGHT)
    disc = p.reach(*MOON, 0.0905, 24)
    p.inks(
        [
            (0, "#0d101d"),
            (0.06, "#181d30"),
            (0.13, "#2a2e46"),
            (0.22, "#48435e"),
            (0.34, "#776174"),
            (0.5, "#b58e8b"),
            (0.75, "#efceb5"),
            (1, "#fff1da"),
        ],
        keep=0.6,
        where=1 - m["whole"],
    )
    sky = m["whole"] * (1 - disc)
    p.sky(
        sky,
        [(0, "#211d38"), (0.2, "#2f2844"), (0.38, "#43324e"), (0.5, "#5c3f55"), (0.62, "#7a5059")],
        side="#dd8b68",
        side_at=(0.70, 0.56, 0.36),
    )

    def clouds(pen, k):
        for x, y, w, h in (
            (1.16, 0.395, 0.18, 0.0055),
            (1.7, 0.24, 0.12, 0.005),
            (1.0, 0.46, 0.11, 0.004),
            (1.3, 0.43, 0.12, 0.004),
        ):
            pen.ellipse([(x - w) * k, (y - h) * k, (x + w) * k, (y + h) * k], fill=255)

    p.cut(clouds, "#d98a75", 0.5, 0.0016, sky)
    p.mix(rgb("#f7dcc4"), disc * 0.5)
    p.glow(rgb("#f3b89a"), p.reach(*MOON, 0.19, 1.3) * 0.20 * (1 - disc))
    for y, h, s, l, r in (
        (0.55, 0.022, 0.42, 0.08, 0.62),
        (0.632, 0.02, 0.44, 0.0, 0.5),
        (0.668, 0.013, 0.42, 0.38, 0.72),
    ):
        p.veil(y, h, "#a98199", s, l, r, m["land"])
    p.rims(0.66, 0.5, rgb("#ef9a78"), 0.34, where=m["land"])
    details(p, m, "#15132a", "#1c1526", "#e2b6a4", "#6d5a80", ("#c9a6b0", 0.4), 0.6)
    glitter(p, m, 0.66, 0.32, "#f0a07c", 0.55)
    lamp(p, m, 1.1)
    p.stars(sky, 16)
    p.motes([(0.51, 0.13, 1.5)], "#fff1d6", 0.0021, 1)
    p.motes(flies(p, 9, 8), "#ffd77e", 0.0017, 0.8)
    return p


def night():
    m = masks()
    p = Plate(NIGHT)
    disc = p.reach(*MOON, 0.0905, 24)
    sky = m["whole"] * (1 - disc)
    p.inks(
        [
            (0, "#020b14"),
            (0.06, "#08202e"),
            (0.14, "#12374a"),
            (0.25, "#285669"),
            (0.4, "#5a8795"),
            (0.6, "#a9c6c6"),
            (0.8, "#e6ead8"),
            (1, "#fffaea"),
        ],
        keep=0.7,
        where=1 - m["whole"],
    )
    p.sky(
        sky,
        [(0, "#01141f"), (0.22, "#04202f"), (0.45, "#0b3040"), (0.62, "#1a4655")],
        side="#1f4d60",
        side_at=(*MOON, 0.42),
    )
    p.glow(rgb("#cfe0d8"), p.reach(*MOON, 0.21, 1.2) * 0.15 * (1 - disc))
    p.stars(sky * (1 - p.reach(*MOON, 0.16, 3)), 330, band=(-0.02, 0.28, 0.11))
    for y, h, s, l, r in (
        (0.55, 0.022, 0.34, 0.08, 0.62),
        (0.632, 0.02, 0.38, 0.0, 0.5),
        (0.668, 0.013, 0.38, 0.38, 0.72),
    ):
        p.veil(y, h, "#5d8492", s, l, r, m["land"])
    p.rims(*MOON, rgb("#a9cfd6"), 0.34, where=m["land"])
    details(p, m, "#04141e", "#0a1a22", "#d3e4dc", "#4f7f8d", ("#7f9fa8", 0.28), 0.55)
    glitter(p, m, 0.68, 0.3, "#dfeee0", 0.5)
    lamp(p, m, 1)
    p.motes(flies(p, 24, 11), "#f2dd74", 0.0018, 0.9)
    return p
