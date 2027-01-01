# Prints and provenance

Trifena’s original [dawn](../../public/art/day.webp) and [night](../../public/art/night.webp) river prints stay on the device with the shell. The two new Open coast prints were created with the built-in ImageGen tool and encoded with `cwebp -q 76`. No external host, runtime generator or user image is involved. The final generation prompts follow.

## [public/art/coast-day.webp](../../public/art/coast-day.webp) · 192,004 bytes

> Wide cinematic 16:9, full bleed original Japanese shin-hanga woodblock print of a small white lighthouse on a distant green headland above a tranquil ocean. Poetic and restrained, exquisitely carved shapes, visible flecks of washi grain and soft ink gradients, atmospheric perspective, a jewel-like vintage travel print. Strictly asymmetric composition for a website wallpaper. A single bright disc at 75 percent across and 27 percent down, a few tiny gliding gulls, the small lighthouse at 85 percent across and 39 percent down. Leave the left half almost completely open with clean luminous sky extending down to a low horizon. Layered coastal bluffs recede in sea mist on the right. Gracefully engraved breaking waves, long glittering reflection of the disc. Silhouette of fennel fronds and wildflowers in the bottom right corner. No words, no signature, no text, no border. Morning, ivory sky into pale blue, deep lapis and turquoise water, vermilion sun and hints of marigold.

## [public/art/coast-night.webp](../../public/art/coast-night.webp) · 125,236 bytes

> Wide cinematic 16:9, full bleed original Japanese shin-hanga woodblock print of a small white lighthouse on a distant green headland above a tranquil ocean. Poetic and restrained, exquisitely carved shapes, visible flecks of washi grain and soft ink gradients, atmospheric perspective, a jewel-like vintage travel print. Strictly asymmetric composition for a website wallpaper. A single bright disc at 75 percent across and 27 percent down, a few tiny gliding gulls, the small lighthouse at 85 percent across and 39 percent down. Leave the left half almost completely open with clean luminous sky extending down to a low horizon. Layered coastal bluffs recede in sea mist on the right. Gracefully engraved breaking waves, long glittering reflection of the disc. Silhouette of fennel fronds and wildflowers in the bottom right corner. No words, no signature, no text, no border. Night, very dark indigo sky with scattered stars, navy water with silver blue foam, glowing full ivory moon and a single warm golden lamp at the lighthouse.

## Reproduction

The CSS controls framing, shading, the two intermediate hours, grain and motion. Keep a clear upper left and one focal point to the right. Inspect both the whole print and the landscape crop in the workspace. In particular check that the horizon is legible on a phone without running through the greeting. Verify the [studio samples](../../tests/e2e/atmosphere.spec.ts-snapshots/390-dark-studio-darwin.png) still identify both worlds.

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

The sheet behind a room is `--liquid` with `--liquid-edge`, and what lies on it is `--pane` with `--pane-edge`. Inside a sheet `--card-stock`, `--rim` and `--binding` point to the pane, so existing cards follow without rules of their own. The corners come from `--shore-edge` and `--pane-round`. Fields, menus, dialogs and sticky cells stay opaque. There is no blur. [`painted.spec.ts`](../../tests/e2e/painted.spec.ts) measures words against the painted pixels in both worlds and all four lights.

## The River chart
The [River chart](../../src/design-system/Current.tsx) carries data and has its own native slider and text equivalents.

For a new world, encode two local WebPs, add an explicit schema value, wire the token pair, studio and public selector, and extend the bounded cache and tests. Keep optional artwork outside the precache. Version cache names or asset URLs when changing cached plates. Check the old print, a cold offline visit, an already cached visit, Paper, reduced motion and the greeting at the largest font setting. The user should always be able to start work on plain paper.

## Home layers

`public/art/mist.webp` and `public/art/ripples.svg` were generated for this project from code, without an image model or an outside source. Both serve as masks and take their colour from the tokens of the hour.
