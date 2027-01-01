# Prints and provenance

Three places, four hours, two shapes: 24 prints in `public/art`, named `world-hour.webp` for wide windows and `world-hour-phone.webp` below 768 px. They are fetched when they are shown. `proofs.webp` holds all twelve at the size of a thumbnail for the pickers. No external host, runtime generator or user image is involved.

| World | What is in it | What changes with the hour |
| --- | --- | --- |
| **Love letter** · the first place everyone sees | An old wisteria over a still lake. Two people sit on a small landing, seen from behind, her head on his shoulder, an open letter beside them. Its pages lift off the wood and become white birds. | Morning mist and lilac water. Golden hour lights every edge from behind. In the evening the moon has risen and a paper lantern stands beside them. At night the moon lays a path to their feet, the lamp burns in the water, and fireflies wake in the garden. |
| **River valley** | Pines above a slow river, a footbridge, a flat boat, two deer, and one house with its lamp lit. | Mist between the hills, smoke from the chimney, long evening cloud, the first star, the Milky Way and fireflies. |
| **Open coast** | Long waves, a white lighthouse on the headland, fennel and daisies on the cliff, two sails far out. | Glitter under the sun, clouds lit from below, the beam of the lamp through the dusk, lights on the boats and moonlight on the pines. |

## How a print is made

The seven masters lie untouched in [`art/`](../../art). Everything else is code: [`scripts/worlds`](../../scripts/worlds) works like a printer who keeps the carved block and changes the inks.

```sh
python3 scripts/worlds/print.py            # all 24 prints and the proof sheet, about a minute
python3 scripts/worlds/print.py letter     # one world
```

1. **The block.** [`matte.py`](../../scripts/worlds/matte.py) finds what stands in front of open sky and water, down to single petals. The River and the Coast use the brightness of the print itself.
2. **The inks.** [`press.py`](../../scripts/worlds/press.py) gives every step from the darkest cut to bare paper a new pigment, so lines stay and the hour changes. The sky is a graded wash, as in a bokashi print.
3. **The light.** Edges that face the sun or moon receive a thin rim. Lamps, the path on the water, mist, stars and fireflies are added as light, in linear values.
4. **The paper.** Grain and fibres are laid over the finished print at its final size.

Random numbers have fixed seeds, so the same command gives the same picture. It needs Python 3.11, NumPy, SciPy, Pillow, OpenCV, Matplotlib and `cwebp`. None of them is part of the app, and no model or network is used. Wide files stay under 285 KB and upright ones under 188 KB.

## The masters

`river-day` and `river-night` are Trifena's original prints. `coast-day` and `coast-night` were made with the built-in ImageGen tool and encoded with `cwebp -q 76`. `letter-wide`, `letter-tall` and `letter-garden` were made with Antigravity's image tool on 1 January 2027. The couple are adults and nobody in particular. The sky on the left of the wide print and the second clump of flowers were joined in code from the other study.

Reference images 1 and 2 were `river-day` and `coast-day`. Image 3 was a first sketch of the scene that is not kept.

**Love letter, wide** (`letter-wide` and the second try, `letter-garden`)

> Wide cinematic landscape, 16:9, full bleed.
>
> Reference image 3 is a first sketch of the scene. Keep its idea and its tenderness, and recut it as a true woodblock print with a wider, calmer view. The two people are smaller than in the sketch and sit further away.
>
> SCENE: a still mountain lake at the start of a spring morning. An ancient wisteria in full bloom grows from the right edge with a dark twisting trunk. Its branches reach left along the top right, and long racemes of lilac, violet and ivory blossom hang at many different lengths like lines of handwriting. Below the flowers a small weathered wooden landing runs from the right bank a little way over the water. At its end sit two young adults in their twenties, a woman and a man who love each other, seen from behind, shoulder to shoulder, her head resting on his shoulder. She wears a long soft ivory dress, dark hair loosely gathered with a sprig of wisteria. He wears a deep indigo jacket. An open handwritten letter lies between them. Three loose pages have lifted on the breeze and drift left over the lake, and farther on the pages have become small white birds, so paper and birds make one rising line. Their two figures melt into one soft reflection in the water. An empty rowing boat is tied to the landing.
>
> LIGHT: a pale rose-gold sun, a clean round disc, low over the hills, with a broken path of warm light on the water leading to the two. Blush and ivory sky, faint lilac at the very top. Thin mist in long bands on the lake.
>
> DISTANCE: five or six receding ridges in dusty lilac, grey-mauve and celadon, feathery pines on the far shore at the right, a tiny boathouse far away.
>
> FOREGROUND: along the whole bottom edge a rich dark bank: irises, peonies, ferns, forget-me-nots, tall dewy grasses, low and dark at the left, higher at the right. Fallen petals on the water.
>
> COMPOSITION, strict, because words will stand on the left: the left 45 percent of the picture above the lower quarter is almost empty luminous sky and pale mist, with only the faintest far ridge, very low contrast, no trees, no clouds with edges, no birds. The sun disc is centred 58 percent from the left and 40 percent from the top, its diameter 7 percent of the width. The two people are centred 70 percent from the left and 60 percent from the top and together are only one fifth of the picture height tall. The far shoreline is at 52 percent from the top. The trunk stands at 92 percent from the left.
>
> PALETTE: blush ivory, rose gold, wisteria lilac, dusty violet, celadon, moss, umber, violet-black ink. Muted and harmonious.
>
> STYLE: an original Japanese shin-hanga woodblock print of museum quality from the 1920s, the same hand and the same edition as the two attached landscape prints (reference images 1 and 2): look at their carved dark contour lines of varying weight, flat mineral pigments laid in many blocks, granular washi paper texture, soft bokashi gradients in the sky, mist cut in long horizontal bands, hundreds of small patient cuts in foliage and water. Richer and deeper than the references, quiet, tender, unhurried. Fine art for a print room. Not anime, not watercolour storybook, not a greeting card, not a poster, not photographic.
> FULL BLEED: the picture runs to all four edges of the image. No paper margin, no frame, no white or cream border, no signature, no seal, no words.

**Love letter, upright** (`letter-tall`)

> Upright picture for a phone, aspect ratio 2:3, full bleed.
>
> Reference image 3 is a first sketch of the scene. Keep its idea and its tenderness, and recut it as a true woodblock print composed for a tall narrow page. The two people are smaller than in the sketch.
>
> SCENE: a still mountain lake at the start of a spring morning. An ancient wisteria in full bloom leans in from the right edge with a dark twisting trunk, and long racemes of lilac, violet and ivory blossom hang from the top right corner at many lengths. A small weathered wooden landing runs from the right edge a little way over the water. At its end sit two young adults in their twenties, a woman and a man who love each other, seen from behind, shoulder to shoulder, her head resting on his shoulder. She wears a long soft ivory dress, dark hair loosely gathered with a sprig of wisteria. He wears a deep indigo jacket. An open handwritten letter lies between them. Two loose pages drift left over the lake and become small white birds. Their two figures melt into one soft reflection in the water. 
>
> LIGHT: a pale rose-gold sun, a clean round disc, low over the hills, with a broken path of warm light on the water. Blush and ivory sky. Thin mist in long bands.
>
> FOREGROUND: along the whole bottom fifth a rich dark bank: irises, peonies, ferns, forget-me-nots, tall dewy grasses.
>
> COMPOSITION, strict, because words will stand on it: the upper third and the left half down to the lake are almost empty luminous sky and mist with very low contrast. The sun disc is centred 52 percent from the left and 43 percent from the top. The two people are centred 72 percent from the left and 56 percent from the top, together about 16 percent of the picture height tall. The far shoreline is at 50 percent from the top.
>
> PALETTE: blush ivory, rose gold, wisteria lilac, dusty violet, celadon, moss, umber, violet-black ink. Muted and harmonious.
>
> STYLE: an original Japanese shin-hanga woodblock print of museum quality from the 1920s, the same hand and the same edition as the two attached landscape prints (reference images 1 and 2): look at their carved dark contour lines of varying weight, flat mineral pigments laid in many blocks, granular washi paper texture, soft bokashi gradients in the sky, mist cut in long horizontal bands, hundreds of small patient cuts in foliage and water. Richer and deeper than the references, quiet, tender, unhurried. Fine art for a print room. Not anime, not watercolour storybook, not a greeting card, not a poster, not photographic.
> FULL BLEED: the picture runs to all four edges of the image. No paper margin, no frame, no white or cream border, no signature, no seal, no words.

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
