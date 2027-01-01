# Prints and provenance

Three places, four hours, two shapes. The 24 horizon prints sit in `public/art`, named `world-hour.webp` for wide windows and `world-hour-phone.webp` below 768 px. They are fetched when they are shown. `proofs.webp` holds all twelve at the size of a thumbnail for the pickers. No external host, runtime generator or user image is involved.

| World | What is in it | What changes with the hour |
| --- | --- | --- |
| **Love letter** · the first place everyone sees | Two figures share a lantern under wisteria. Her hair unwinds into birds. A paper boat and two swans close the page. | Rose and honey give way to violet and indigo. The lantern beside the swans stays gold. |
| **River valley** | Two deer, a footbridge and a house beneath the pines. Two mandarin ducks swim among irises and maple leaves. | Jade water turns deep teal. Stars, windows and dragonflies catch the light. |
| **Open coast** | Sails and poppies beneath a lighthouse. Two starfish, shells and curls of foam fill the tide pool. | Cobalt, ochre and vermilion change to midnight blue with gold outlines on the waves. |

## How a print is made

Keep the masters in [art](../../art). [The prompts](CANVAS.md) record their provenance.

```sh
python3 scripts/worlds/print.py            # all worlds and the proof sheet
python3 scripts/worlds/print.py letter     # one world and the proof sheet
```

[canvas.py](../../scripts/worlds/canvas.py) takes a daylight and a moonlit study, lights their edges for Golden hour and adds a band of sunset light for Evening. It also prints one upright water study per hour as `world-hour-bank.webp`. The public page uses the upper part around the chapters and the lower part to close the page. Home reserves the painting for the space after the last widget. [Home](HOME.md) explains how the intervening spaces work. CSS selects only the current place and light. The worker caches requested prints at runtime. Change the edition query in tokens and `plateOf` together when replacing an existing print.

The printer needs Python 3.11, NumPy, SciPy, Pillow and `cwebp`. Wide files stay under 285 KB, phone files under 188 KB and water studies under 180 KB. The two welcome illustrations, `pair` and `book`, keep their transparency. The preview sheet is 840 × 476 px. All 36 world prints stay out of the precache.

## A new world or hour

Keep the upper left open and one focal point to the right. Add the recipe to `scripts/worlds`, the name to `worlds` and `pigments` in [`useTheme.ts`](../../src/core/theme/useTheme.ts) and to the schema, the print tokens and a palette for each hour to [`tokens.css`](../../src/design-system/tokens.css), and the column to the proof sheet. The unit tests then check that every file exists and every palette holds its contrast. Look at the cover, Home, a room and the studio at 1440, 820 and 390 px in all four hours, and run [`painted.spec.ts`](../../tests/e2e/painted.spec.ts). Check Paper, reduced motion, a cold offline visit and the largest font. The user should always be able to start work on plain paper.

## Drawings

The small [ink drawings](../../src/design-system/Print.tsx) are original paths on a 120 × 72 grid. [`scripts/prints.mjs`](../../scripts/prints.mjs) writes all 24 into one sheet, `public/art/prints.svg` (27 KB, 9 KB compressed). The worker keeps it offline and no script carries it. Two inks are used: the ink of the surrounding text, and one sun that turns into the moon at night. A drawing carries no information and has no accessible name.

- Each room has one motif of its own, set in `Print.tsx`. Nature comes first, and affection shows in pairs: two birds on a bough, two swans, two cups, two trees with one sun between them.
- `<Heading room>` stands the drawing on the rim of the page. Below 1100 px it leaves its own sun at home and becomes a silhouette before the painted one. On a phone it waits beside the name and takes no row.
- Home puts it beside the way in. Body, Goals, a widget of one column, and Habits on a narrow screen go without, since they have a picture of their own or no room.
- `<Empty motif>` takes a second motif, so an empty room does not repeat its heading.
- Three tailpieces (`tail-vine`, `tail-birds`, `tail-water`) close each page sheet. They are masks and take the colours of the hour.
- Paper richness and Sanctuary Mode hide all of them.

To add one, draw it in the script, run `node scripts/prints.mjs`, extend `Motif` and look at it in `/design` in both modes.

## Organic liquid glass

The sheet behind a room is `--liquid` with `--liquid-edge`, and what lies on it is `--pane` with `--pane-edge`. Inside a sheet `--card-stock`, `--rim` and `--binding` point to the pane, so existing cards follow without rules of their own. The corners come from `--shore-edge` and `--pane-round`. Fields, menus, dialogs and sticky cells stay opaque. There is no blur. [`painted.spec.ts`](../../tests/e2e/painted.spec.ts) measures words against the painted pixels in all three worlds and all four lights, on the signed-out cover at five widths too.

## The River chart
The [River chart](../../src/design-system/Current.tsx) carries data and has its own native slider and text equivalents.

## Home layers

`public/art/mist.webp` and `public/art/ripples.svg` were generated for this project from code, without an image model or an outside source. Both serve as masks and take their colour from the tokens of the hour.
