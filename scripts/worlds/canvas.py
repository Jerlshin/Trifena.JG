"""Two studies of the horizon and one continuous painting of the water below it."""

import numpy as np

from press import Image, MASTERS, Plate, rgb, smooth

GOLD = [(0, "23102d"), (.24, "6c3543"), (.5, "ce6441"), (.75, "ffad55"), (1, "fff9d1")]
DUSK = [(0, "160f30"), (.2, "52386e"), (.42, "be6878"), (.68, "ffbf88"), (1, "fff3da")]
MOON = [(0, "050c24"), (.3, "112154"), (.5, "213e79"), (.75, "5673bc"), (1, "deedff")]
STREAM = [(0, "031428"), (.35, "063449"), (.6, "167481"), (.82, "72b4c7"), (1, "e2fcff")]
FOCUS = {"letter": (.605, .34), "river": (.612, .316), "coast": (.587, .303)}


def horizon(style, world, hour):
    x, y = FOCUS[world]
    source = "dawn" if hour in ("morning", "golden") else "moon"
    p = Plate((MASTERS / "painting" if style == "painting" else MASTERS) / f"{world}-{source}.webp", 1672)
    if hour == "golden":
        p.inks(GOLD, keep=.87, where=.67)
        p.rims(x, y, rgb("ffb453"), .48)
        p.glow(rgb("ffbc52"), p.reach(x, y, .25) * .48)
    if hour == "evening":
        # The last daylight clings to the horizon and to the path on the water.
        p.inks(DUSK, keep=.68, where=.6)
        p.glow(rgb("ff7554"), p.reach(x, y, .33) * .55)
        p.veil(.57, .08, "ffc0a1", .18, right=.83)
    return p.image()


# What glows after dark in each painted closing scene: where it stands and how far it reaches.
LAMPS = {("painting", "letter"): (.657, .565, .1)}
FIREFLIES = [(.29, .3, 1), (.72, .36, 1.1), (.36, .74, .8), (.83, .52, .9), (.13, .55, 1.2)]
# How much of its own colour a closing scene keeps by night, and how deep the night ink goes.
DARK = {"natural": (.34, 1), "artistic": (.72, .62), "painting": (.46, .94)}


def bank(style, world, hour):
    """The closing scene. Every style has one of its own in every place, and each keeps its hand
    from hour to hour: the folk prints keep their gold, the paintings their lamps."""
    desk = MASTERS if style == "artistic" else MASTERS / style
    p = Plate(desk / f"{world}-bank.webp", 1672)
    if hour == "golden":
        p.inks(GOLD, keep=.92, where=.4 if style == "artistic" else .55)
    if hour in ("evening", "night"):
        daylight = p.a.copy()
        keep, depth = DARK[style]
        p.inks(STREAM if world == "river" else MOON, keep=keep, where=depth)
        if style == "natural":
            # A light picture needs more than another ink before it is night.
            p.a = p.a * .62
        if hour == "evening":
            p.inks(DUSK, keep=.78, where=.38 if style == "artistic" else .58)
        if (style, world) in LAMPS:
            x, y, size = LAMPS[style, world]
            lamp = p.reach(x, y, size, 1.5)
            p.mix(daylight, lamp * smooth(.2, .57, daylight[:, :, 0]))
            p.glow(rgb("ffab44"), lamp * .2)
        if world == "river" and style != "artistic":
            p.motes(FIREFLIES, "ffd365", .003)
    return p.image()


def passage(style, world, hour):
    """The land between the horizon and the closing scene, seen from above. Cards and words lie on
    it, so it stays pale by day and low by night, and its foot runs on into its own head."""
    desk = MASTERS if style == "artistic" else MASTERS / style
    p = Plate(desk / f"{world}-path.webp", 1024)
    if hour == "golden":
        p.inks(GOLD, keep=.94, where=.34)
    if hour in ("evening", "night"):
        ink = STREAM if world == "river" else MOON
        if style == "artistic":
            # The cream ground becomes lacquer and the ornaments light up on it.
            light = p.light[..., None]
            p.a = np.clip((1 - light) * .92 + (p.a - light) * 1.15, 0, 1)
            p.inks(ink, keep=1.1, where=.45)
        else:
            p.inks(ink, keep=DARK[style][0])
            p.a = p.a * .45
        if hour == "evening":
            p.inks(DUSK, keep=.8, where=.3 if style == "artistic" else .5)
    return joined(p.image())


def joined(image, share=.1):
    """Lays the last tenth of a picture over its first, so that it can repeat below itself."""
    a = np.asarray(image, float)
    over = round(len(a) * share)
    fade = smooth(0, 1, np.linspace(0, 1, over))[:, None, None]
    a[:over] = a[-over:] * (1 - fade) + a[:over] * fade
    return Image.fromarray(a[:-over].round().astype("uint8"))
