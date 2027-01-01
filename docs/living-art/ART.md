# Prints and provenance

Three places, four hours, two shapes. The 24 horizon prints sit in `public/art`, named `world-hour.webp` for wide windows and `world-hour-phone.webp` below 768 px. They are fetched when they are shown. `proofs.webp` holds all twelve at the size of a thumbnail for the pickers. No external host, runtime generator or user image is involved.

| World | What is in it | What changes with the hour |
| --- | --- | --- |
| **Love letter** · the first place everyone sees | A kiss under flowering wisteria. A letter lies on the landing by a lit lantern. The water leads past lilies to a paper boat and two swans. | Rose dawn, honey light, violet afterglow and a starry night. The fireflies and the village lights come out with the moon. |
| **River valley** | Pines above a slow river, a footbridge, a flat boat, two deer, and one house with its lamp lit. | Mist between the hills, smoke from the chimney, long evening cloud, the first star, the Milky Way and fireflies. |
| **Open coast** | Long waves, a white lighthouse on the headland, fennel and daisies on the cliff, two sails far out. | Glitter under the sun, clouds lit from below, the beam of the lamp through the dusk, lights on the boats and moonlight on the pines. |

## How a print is made

Keep the masters in [art](../../art). [The prompts](CANVAS.md) record their provenance.

```sh
python3 scripts/worlds/print.py            # all worlds and the proof sheet
python3 scripts/worlds/print.py letter     # one world and the proof sheet
```

[canvas.py](../../scripts/worlds/canvas.py) takes a daylight and a moonlit study, lights their edges for Golden hour and adds a band of sunset light for Evening. It also prints one upright water study per hour as `world-hour-bank.webp`. The near and far details share that one file. The public page and Home place the far details under the content and let the near ones come into full view below the last actions. The world and hour select the background in CSS. The worker caches requested prints at runtime. Change the edition query in both tokens and `plateOf` when replacing an existing print to avoid stale CacheFirst responses.

Only Love letter has a water study in this release. River and Coast still use their earlier recipes. The printer needs Python 3.11, NumPy, SciPy, Pillow, OpenCV, Matplotlib and `cwebp`. Wide files stay under 285 KB, phone files under 188 KB and water studies under 180 KB.

**Open coast, day**

> Wide cinematic 16:9, full bleed original Japanese shin-hanga woodblock print of a small white lighthouse on a distant green headland above a tranquil ocean. Poetic and restrained, exquisitely carved shapes, visible flecks of washi grain and soft ink gradients, atmospheric perspective, a jewel-like vintage travel print. Strictly asymmetric composition for a website wallpaper. A single bright disc at 75 percent across and 27 percent down, a few tiny gliding gulls, the small lighthouse at 85 percent across and 39 percent down. Leave the left half almost completely open with clean luminous sky extending down to a low horizon. Layered coastal bluffs recede in sea mist on the right. Gracefully engraved breaking waves, long glittering reflection of the disc. Silhouette of fennel fronds and wildflowers in the bottom right corner. No words, no signature, no text, no border. Morning, ivory sky into pale blue, deep lapis and turquoise water, vermilion sun and hints of marigold.

**Open coast, night**

> Wide cinematic 16:9, full bleed original Japanese shin-hanga woodblock print of a small white lighthouse on a distant green headland above a tranquil ocean. Poetic and restrained, exquisitely carved shapes, visible flecks of washi grain and soft ink gradients, atmospheric perspective, a jewel-like vintage travel print. Strictly asymmetric composition for a website wallpaper. A single bright disc at 75 percent across and 27 percent down, a few tiny gliding gulls, the small lighthouse at 85 percent across and 39 percent down. Leave the left half almost completely open with clean luminous sky extending down to a low horizon. Layered coastal bluffs recede in sea mist on the right. Gracefully engraved breaking waves, long glittering reflection of the disc. Silhouette of fennel fronds and wildflowers in the bottom right corner. No words, no signature, no text, no border. Night, very dark indigo sky with scattered stars, navy water with silver blue foam, glowing full ivory moon and a single warm golden lamp at the lighthouse.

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
