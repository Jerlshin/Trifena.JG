"""Two studies of the horizon and one continuous painting of the water below it."""

from press import MASTERS, Plate, rgb, smooth

GOLD = [(0, "23102d"), (.24, "6c3543"), (.5, "ce6441"), (.75, "ffad55"), (1, "fff9d1")]
DUSK = [(0, "160f30"), (.2, "52386e"), (.42, "be6878"), (.68, "ffbf88"), (1, "fff3da")]
MOON = [(0, "050c24"), (.3, "112154"), (.5, "213e79"), (.75, "5673bc"), (1, "deedff")]
STREAM = [(0, "031428"), (.35, "063449"), (.6, "167481"), (.82, "72b4c7"), (1, "e2fcff")]
FOCUS = {"letter": (.605, .34), "river": (.612, .316), "coast": (.587, .303)}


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
        p.inks(STREAM if world == "river" else MOON, keep=.24 if world == "letter" else .44)
        if hour == "evening":
            p.inks(DUSK, keep=.76, where=.62)
        if world == "letter":
            # Keep the paper lantern and its broken reflection warm.
            lantern = p.reach(.245, .61, .12, 1.5)
            p.mix(daylight, lantern * smooth(.2, .57, daylight[:, :, 0]))
            p.glow(rgb("ffab44"), lantern * .18)
        elif world == "river":
            p.rims(.48, .44, rgb("8fffee"), .34)
            p.motes([(.29, .36, 1), (.72, .5, 1.1), (.4, .72, .8),
                     (.8, .59, .9), (.13, .61, 1.2)], "ffd365", .003)
        else:
            # Cool blue light on the sunken crests of the sand.
            p.glow(rgb("56deff"), smooth(.6, .9, p.light) * .34)
    return p.image()
