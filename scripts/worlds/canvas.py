"""Two studies of the horizon and one continuous painting of the water below it."""

from press import MASTERS, Plate, rgb, smooth

GOLD = [(0, "23102d"), (.24, "6c3543"), (.5, "ce6441"), (.75, "ffad55"), (1, "fff9d1")]
DUSK = [(0, "160f30"), (.2, "52386e"), (.42, "be6878"), (.68, "ffbf88"), (1, "fff3da")]
MOON = [(0, "050c24"), (.3, "112154"), (.5, "213e79"), (.75, "5673bc"), (1, "deedff")]
FOCUS = {"letter": (.605, .34)}


def horizon(world, hour):
    x, y = FOCUS[world]
    source = "dawn" if hour in ("morning", "golden") else "moon"
    p = Plate(MASTERS / f"{world}-{source}.webp", 1672)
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


def bank(world, hour):
    p = Plate(MASTERS / f"{world}-bank.webp", 960)
    if hour == "golden":
        p.inks(GOLD, keep=.9, where=.57)
    if hour in ("evening", "night"):
        daylight = p.a.copy()
        p.inks(MOON, keep=.24)
        if hour == "evening":
            p.inks(DUSK, keep=.76, where=.62)
        # Keep the paper lantern and its broken reflection warm.
        lantern = p.reach(.28, .68, .105, 3)
        p.mix(daylight, lantern * smooth(.2, .57, daylight[:, :, 0]))
        p.glow(rgb("ffab44"), lantern * .18)
    return p.image()
