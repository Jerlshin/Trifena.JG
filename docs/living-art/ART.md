# Prints and provenance

Trifena’s original [dawn](../../public/art/day.webp) and [night](../../public/art/night.webp) river prints stay on the device with the shell. The two new Open coast prints were created with the built-in ImageGen tool and encoded with `cwebp -q 76`. No external host, runtime generator or user image is involved. The final generation prompts follow.

## [public/art/coast-day.webp](../../public/art/coast-day.webp) · 192,004 bytes

> Wide cinematic 16:9, full bleed original Japanese shin-hanga woodblock print of a small white lighthouse on a distant green headland above a tranquil ocean. Poetic and restrained, exquisitely carved shapes, visible flecks of washi grain and soft ink gradients, atmospheric perspective, a jewel-like vintage travel print. Strictly asymmetric composition for a website wallpaper. A single bright disc at 75 percent across and 27 percent down, a few tiny gliding gulls, the small lighthouse at 85 percent across and 39 percent down. Leave the left half almost completely open with clean luminous sky extending down to a low horizon. Layered coastal bluffs recede in sea mist on the right. Gracefully engraved breaking waves, long glittering reflection of the disc. Silhouette of fennel fronds and wildflowers in the bottom right corner. No words, no signature, no text, no border. Morning, ivory sky into pale blue, deep lapis and turquoise water, vermilion sun and hints of marigold.

## [public/art/coast-night.webp](../../public/art/coast-night.webp) · 125,236 bytes

> Wide cinematic 16:9, full bleed original Japanese shin-hanga woodblock print of a small white lighthouse on a distant green headland above a tranquil ocean. Poetic and restrained, exquisitely carved shapes, visible flecks of washi grain and soft ink gradients, atmospheric perspective, a jewel-like vintage travel print. Strictly asymmetric composition for a website wallpaper. A single bright disc at 75 percent across and 27 percent down, a few tiny gliding gulls, the small lighthouse at 85 percent across and 39 percent down. Leave the left half almost completely open with clean luminous sky extending down to a low horizon. Layered coastal bluffs recede in sea mist on the right. Gracefully engraved breaking waves, long glittering reflection of the disc. Silhouette of fennel fronds and wildflowers in the bottom right corner. No words, no signature, no text, no border. Night, very dark indigo sky with scattered stars, navy water with silver blue foam, glowing full ivory moon and a single warm golden lamp at the lighthouse.

## Reproduction

The CSS controls framing, shading, the two intermediate hours, grain and motion. Keep a clear upper left and one focal point to the right. Inspect both the whole print and the landscape crop in the workspace. In particular check that the horizon is legible on a phone without running through the greeting. Verify the [studio samples](../../tests/e2e/atmosphere.spec.ts-snapshots/390-dark-studio-darwin.png) still identify both worlds.

The smaller [ink drawings](../../src/design-system/Print.tsx) use original SVG paths on a 120 × 72 grid. A round sun, tapered strokes and a single silhouette distinguish the boat, sprig, hill and quill. Use the same component when space permits. It carries no information or accessible name. The [River chart](../../src/design-system/Current.tsx) carries data and has its own native slider and text equivalents.

For a new world, encode two local WebPs, add an explicit schema value, wire the token pair, studio and public selector, and extend the bounded cache and tests. Keep optional artwork outside the precache. Version cache names or asset URLs when changing cached plates. Check the old print, a cold offline visit, an already cached visit, Paper, reduced motion and the greeting at the largest font setting. The user should always be able to start work on plain paper.

## Home layers

`public/art/mist.webp` and `public/art/ripples.svg` were generated for this project from code, without an image model or an outside source. Both serve as masks and take their colour from the tokens of the hour.
