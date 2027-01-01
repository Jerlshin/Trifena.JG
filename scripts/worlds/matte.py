"""Finds the open paper, sky and water, behind everything that stands in front of it."""

import cv2
from press import gaussian_filter, np, read
from scipy.ndimage import uniform_filter


def guided(I, p, r, eps):
    mi, mp = uniform_filter(I, r), uniform_filter(p, r)
    cov = uniform_filter(I * p, r) - mi * mp
    var = uniform_filter(I * I, r) - mi * mi
    a = cov / (var + eps)
    b = mp - a * mi
    return uniform_filter(a, r) * I + uniform_filter(b, r)


def matte(src, L):
    im = np.asarray(read(src))[..., ::-1].copy()
    h, w = im.shape[:2]
    a = im[..., ::-1] / 255.0
    lum = np.einsum("ijk,k->ij", a, np.array([0.2126, 0.7152, 0.0722]))
    y, x = np.mgrid[0:h, 0:w]
    u, v = x / w, y / h
    rough = np.sqrt(np.clip(gaussian_filter(lum**2, 3) - gaussian_filter(lum, 3) ** 2, 0, None))
    a[..., 0] - a[..., 2]
    green = a[..., 1] - (a[..., 0] + a[..., 2]) / 2
    m = np.full((h, w), cv2.GC_PR_BGD, np.uint8)
    m[(lum < 0.47)] = cv2.GC_PR_FGD
    m[(green > 0.02)] = cv2.GC_PR_FGD
    m[(rough > 0.06)] = cv2.GC_PR_FGD
    m[(lum > 0.72) & (rough < 0.02) & (green < 0.02)] = cv2.GC_BGD
    fig = np.zeros((h, w), np.uint8)
    for poly in L["solid"]:
        cv2.fillPoly(fig, [np.array([(px * w, py * h) for px, py in poly], np.int32)], 1)
    for poly in L["water"]:
        q = np.zeros((h, w), np.uint8)
        cv2.fillPoly(q, [np.array([(px * w, py * h) for px, py in poly], np.int32)], 1)
        m[(q == 1) & (green < 0.05)] = cv2.GC_BGD
    m[fig == 1] = cv2.GC_FGD
    bg, fg = np.zeros((1, 65)), np.zeros((1, 65))
    cv2.grabCut(im, m, None, bg, fg, 3, cv2.GC_INIT_WITH_MASK)
    front = ((m == 1) | (m == 3)).astype(np.uint8)
    n, lab, st, _ = cv2.connectedComponentsWithStats(front)
    for i in range(1, n):
        if st[i, 4] < 60:
            front[lab == i] = 0
    pink = a[..., 0] - a[..., 1]
    for (x0, y0, x1, y1), hue, least in L["clear"]:
        box = (u > x0) & (u < x1) & (v > y0) & (v < y1)
        front[box & (pink > hue) & (lum > least)] = 0
    # nothing inside the figures is ever open, whatever its tone
    core = cv2.erode(fig, np.ones((9, 9), np.uint8))
    for x0, y0, x1, y1 in L.get("wet", []):
        core[(u > x0) & (u < x1) & (v > y0) & (v < y1)] = 0
        front[(u > x0) & (u < x1) & (v > y0) & (v < y1) & (a[..., 2] - a[..., 0] > -0.055) & (lum > 0.45)] = 0
    front[core == 1] = 1
    for x0, y0, x1, y1 in L.get("under", []):
        front[
            (u > x0)
            & (u < x1)
            & (v > y0)
            & (v < y1)
            & (a[..., 2] - a[..., 0] > -0.01)
            & (np.abs(a[..., 2] - a[..., 1]) < 0.06)
            & (lum > 0.14)
        ] = 0
    for poly, drops, stems in L.get("far", []):
        q = np.zeros((h, w), np.uint8)
        cv2.fillPoly(q, [np.array([(px * w, py * h) for px, py in poly], np.int32)], 1)
        q = q == 1
        keep = np.zeros((h, w), bool)
        for x0, y0, x1, y1 in drops:
            keep |= (
                (u > x0) & (u < x1) & (v > y0) & (v < y1) & ((a[..., 0] + a[..., 2]) / 2 - a[..., 1] > 0.012)
            )
        for x0, y0, x1, y1 in stems:
            keep |= (
                (u > x0) & (u < x1) & (v > y0) & (v < y1) & ((a[..., 1] - a[..., 2] > 0.045) | (lum < 0.36))
            )
        front[q] = (front & keep)[q]
    front = cv2.morphologyEx(front, cv2.MORPH_OPEN, np.ones((2, 2), np.uint8))
    f = guided(lum, front.astype(float), 5, 1e-3)
    return np.clip((f - 0.12) / 0.76, 0, 1), fig


TALL = dict(
    wet=[(0.55, 0.684, 0.715, 0.712)],
    clear=[
        ((0.53, 0.52, 0.80, 0.745), 0.055, 0.70),
        ((0.84, 0.57, 1, 0.665), -1, 0.74),
        ((0.63, 0.53, 0.76, 0.56), 0.03, 0.60),
    ],
    solid=[
        [
            (0.573, 0.650),
            (0.583, 0.632),
            (0.61, 0.622),
            (0.612, 0.598),
            (0.632, 0.578),
            (0.652, 0.574),
            (0.655, 0.55),
            (0.675, 0.545),
            (0.69, 0.535),
            (0.715, 0.532),
            (0.735, 0.54),
            (0.735, 0.557),
            (0.755, 0.566),
            (0.772, 0.59),
            (0.775, 0.612),
            (0.77, 0.645),
            (0.81, 0.650),
            (0.87, 0.655),
            (1, 0.668),
            (1, 0.74),
            (0.9, 0.718),
            (0.755, 0.70),
            (0.753, 0.748),
            (0.727, 0.748),
            (0.725, 0.695),
            (0.68, 0.69),
            (0.55, 0.676),
            (0.55, 0.716),
            (0.527, 0.716),
            (0.527, 0.672),
            (0.505, 0.663),
            (0.505, 0.654),
            (0.526, 0.652),
            (0.526, 0.638),
            (0.549, 0.638),
            (0.549, 0.65),
        ],
        [(0.57, 0.676), (0.63, 0.683), (0.63, 0.692), (0.612, 0.710), (0.585, 0.710), (0.566, 0.690)],
        [(0.65, 0.68), (0.715, 0.69), (0.715, 0.706), (0.645, 0.710)],
    ],
    water=[
        [
            (0.35, 0.735),
            (0.52, 0.735),
            (0.56, 0.725),
            (0.72, 0.755),
            (0.76, 0.755),
            (0.9, 0.73),
            (0.98, 0.745),
            (0.9, 0.77),
            (0.75, 0.80),
            (0.62, 0.84),
            (0.45, 0.80),
        ]
    ],
)
_W, _A = 1584, 240


def outline(pts):
    return [((x * 1344 + _A) / _W, y) for x, y in pts]


def across(x0, y0, x1, y1):
    return ((x0 * 1344 + _A) / _W, y0, (x1 * 1344 + _A) / _W, y1)


FAR = [
    (
        outline(
            [
                (0.735, 0.39),
                (0.79, 0.385),
                (0.84, 0.36),
                (0.905, 0.36),
                (0.905, 0.44),
                (0.935, 0.495),
                (0.943, 0.53),
                (0.958, 0.56),
                (0.96, 0.60),
                (0.93, 0.625),
                (0.86, 0.635),
                (0.80, 0.63),
                (0.735, 0.60),
            ]
        ),
        [
            across(0.846, 0.33, 0.884, 0.545),
            across(0.870, 0.33, 0.906, 0.50),
            across(0.735, 0.33, 0.752, 0.44),
            across(0.76, 0.33, 0.78, 0.43),
        ],
        [across(0.855, 0.53, 0.965, 0.64)],
    ),
    (
        outline([(0.962, 0.345), (1, 0.345), (1, 0.505), (0.985, 0.465), (0.978, 0.42), (0.974, 0.38)]),
        [across(0.95, 0.3, 0.976, 0.362)],
        [],
    ),
]
WIDE = dict(
    under=[across(0.7735, 0.772, 0.8915, 0.845)],
    far=FAR,
    wet=[across(0.598, 0.7165, 0.668, 0.745)],
    solid=[
        outline(
            [
                (0.607, 0.672),
                (0.6095, 0.661),
                (0.623, 0.645),
                (0.624, 0.617),
                (0.631, 0.595),
                (0.639, 0.586),
                (0.642, 0.562),
                (0.654, 0.560),
                (0.657, 0.549),
                (0.666, 0.544),
                (0.6735, 0.552),
                (0.673, 0.574),
                (0.683, 0.583),
                (0.688, 0.599),
                (0.691, 0.632),
                (0.689, 0.648),
                (0.698, 0.648),
                (0.698, 0.6675),
                (0.713, 0.675),
                (0.7115, 0.6305),
                (0.717, 0.629),
                (0.7195, 0.6385),
                (0.789, 0.663),
                (0.823, 0.663),
                (0.830, 0.666),
                (0.826, 0.697),
                (0.896, 0.7125),
                (0.896, 0.685),
                (0.9055, 0.685),
                (0.9055, 0.714),
                (1, 0.734),
                (1, 0.851),
                (0.906, 0.802),
                (0.906, 0.814),
                (0.8925, 0.814),
                (0.8925, 0.796),
                (0.7715, 0.759),
                (0.7715, 0.817),
                (0.7585, 0.817),
                (0.7585, 0.7525),
                (0.682, 0.725),
                (0.682, 0.780),
                (0.670, 0.780),
                (0.670, 0.725),
                (0.597, 0.700),
                (0.597, 0.743),
                (0.587, 0.743),
                (0.587, 0.700),
                (0.579, 0.685),
                (0.579, 0.677),
                (0.587, 0.6785),
                (0.587, 0.660),
                (0.597, 0.660),
                (0.597, 0.6755),
            ]
        ),
        outline([(0.604, 0.706), (0.631, 0.7155), (0.628, 0.737), (0.612, 0.739)]),
        outline([(0.6365, 0.719), (0.664, 0.728), (0.6625, 0.735), (0.6365, 0.737)]),
    ],
    water=[
        outline(
            [
                (0.585, 0.752),
                (0.665, 0.79),
                (0.75, 0.83),
                (0.79, 0.82),
                (0.80, 0.85),
                (0.72, 0.87),
                (0.68, 0.90),
                (0.60, 0.89),
                (0.55, 0.80),
            ]
        )
    ],
    clear=[(across(0.59, 0.53, 0.84, 0.70), 0.055, 0.70), (across(0.84, 0.55, 0.97, 0.72), -1, 0.74)],
)
