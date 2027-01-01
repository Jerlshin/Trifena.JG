# Prints and provenance

Three styles, three places, four hours and two shapes: 72 horizons. They are fetched when they are shown. No external host, runtime generator or user image is involved.

| Style | Stored as | Files | Character |
| --- | --- | --- | --- |
| **Natural** · where everyone starts | `natural` | `public/art/natural` | Quiet woodblock landscapes: open sky, soft hills and one house with its lamp lit |
| **Artistic** | `artistic` | `public/art` | Folk art in flat, bold colour with gold lines |
| **Painting** | `painting` | `public/art/painting` | Rich gouache paintings, full of blossom and light |

Files are named `world-hour.webp` for wide windows, `world-hour-phone.webp` below 768 px and `world-hour-bank.webp` for the water at the foot of a page. Each folder has a `proofs.webp` with all twelve prints at the size of a thumbnail for the pickers. The artistic prints keep the addresses they were first published under, so a page that is still open finds them. Every style also has a closing scene, a pair of swans and a book of its own.

| World | What is in it | What changes with the hour |
| --- | --- | --- |
| **River valley** · the first place everyone sees | Pines, a footbridge, two deer and one house above a river | The sun gives way to a full moon. Windows and fireflies light up. |
| **Love letter** | Two people on a landing under an old wisteria | Rose and honey turn to violet and indigo. The lantern stays gold. |
| **Open coast** | A white lighthouse above long waves | The water darkens to midnight blue and the lamp is lit. |

Every page ends close to the water. No two of these nine closing scenes share a subject:

| | Natural | Artistic | Painting |
| --- | --- | --- | --- |
| **River valley** | A heron beside three stepping stones | Two dancing cranes | A pair of mandarin ducks |
| **Love letter** | An empty boat with an open letter | Two koi that make a heart | Two swans and a paper lantern |
| **Open coast** | Three sandpipers at the edge of a wave | Two seahorses with linked tails | A sea turtle in a clear cove |

Between the sky and the closing scene lies the land in the middle, seen from above:

| | Natural | Artistic | Painting |
| --- | --- | --- | --- |
| **River valley** | A stream between terraces and pines | A ribbon river, maple and magnolia | A brook through a spring meadow |
| **Love letter** | A lilac lake with islets and paper boats | A flowered ribbon, lotus and wisteria | A pond between peonies |
| **Open coast** | The edge of the tide on a pale beach | Scalloped waves, coral and shells | Clear shallows between sandbanks |

It is one element, `.midland`, in every room and on Home, and `.welcome::before` on the front page. `--midland-depth` says how clearly it shows. The foot of each picture runs on into its head, so a page can have any length. Words on the open page stand in their own pool of mist above it. People can switch it off as *Middle landscape* under Scenery.

## The feel of a style

A style reaches further than its pictures. [The tokens](../../src/design-system/tokens.css) carry three parts, and each can be taken from another style:

| Part | On the root | Natural | Artistic | Painting |
| --- | --- | --- | --- | --- |
| Colours | `data-colour` | Warm paper, tinted by the place | Cream by day and lacquer after dark, in green, plum or navy | Primed linen in the air of the place |
| Texture | `data-texture` | Washi fibres | Gold waves, `scales.svg` | Canvas weave, with thinned paint at the corners of a sheet |
| Frames | `data-frame` | Liquid glass | A double gold line and leaf-shaped corners, heavier headings | No outline, a wavering edge, a shadow in the colour of the water, lighter headings |

The small drawings follow `data-art`. Artistic adds a gold contour, and Painting lays a wash behind them.

[pigments.py](../../scripts/worlds/pigments.py) writes the colours of the two bolder styles into the tokens. It takes hue and strength from the prints and gives every tone exactly the luminance of the natural tone it replaces, so measured contrast still holds. Run it after a print changes, and never edit the lines between its marks by hand.

## How a print is made

Keep the masters in [art](../../art). [The prompts](CANVAS.md) record their provenance.

```sh
python3 scripts/worlds/print.py                  # everything, about a minute
python3 scripts/worlds/print.py natural          # one style and its proof sheet
python3 scripts/worlds/print.py painting river   # one world of one style
```

**Artistic and Painting** share one composition. [canvas.py](../../scripts/worlds/canvas.py) takes a daylight and a moonlit study, lights their edges for Golden hour and adds a band of sunset light for Evening. 

The same file prints the closing scene and the middle landscape (`-path`) of every style. After dark the cream ground of the folk prints turns to lacquer and their ornaments light up. Natural gets a deep night ink, Artistic keeps its gold, and the lantern and the fireflies of the paintings are lit.

**Natural** has a recipe for each hour in [river.py](../../scripts/worlds/river.py), [coast.py](../../scripts/worlds/coast.py) and [letter.py](../../scripts/worlds/letter.py):

1. **The block.** [`matte.py`](../../scripts/worlds/matte.py) finds what stands in front of open sky and water, down to single petals. The River and the Coast use the brightness of the print itself.
2. **The inks.** [`press.py`](../../scripts/worlds/press.py) gives every step from the darkest cut to bare paper a new pigment, so lines stay and the hour changes. The sky is a graded wash, as in a bokashi print.
3. **The light.** Edges that face the sun or moon receive a thin rim. Lamps, the path on the water, mist, stars and fireflies are added as light, in linear values.
4. **The paper.** Grain and fibres are laid over the finished print at its final size.

Random numbers have fixed seeds, so the same command gives the same picture. It needs Python 3.11, NumPy, SciPy, Pillow, OpenCV, Matplotlib and `cwebp`. None of them is part of the app, and no model or network is used. Wide files stay under 285 KB and upright ones under 188 KB.

Wide files stay under 285 KB, phone files under 188 KB and water studies under 180 KB. `pair` and `book` keep their transparency. All horizons and banks stay out of the precache. The worker caches what is shown. When an existing print is replaced, raise its number in the tokens and in `paint` together, or give it one: the painted Love letter is at 2.

## A new world or hour

Keep the upper left open and one focal point to the right. Paint it in all three styles. Add the recipe to `scripts/worlds`, the name to `worlds` and `pigments` in [`useTheme.ts`](../../src/core/theme/useTheme.ts) and to the schema, the print tokens and a palette for each hour to [`tokens.css`](../../src/design-system/tokens.css), and the column to the proof sheet. The unit tests then check that every file exists and every palette holds its contrast. Look at the cover, Home, a room and the studio at 1440, 820 and 390 px in all four hours, and run [`painted.spec.ts`](../../tests/e2e/painted.spec.ts). Check Paper, reduced motion, a cold offline visit and the largest font. The user should always be able to start work on plain paper.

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

The sheet behind a room is `--liquid` with `--liquid-edge`, and what lies on it is `--pane` with `--pane-edge`. Inside a sheet `--card-stock`, `--rim` and `--binding` point to the pane, so existing cards follow without rules of their own. The corners come from `--shore-edge` and `--pane-round`. Fields, menus, dialogs and sticky cells stay opaque. There is no blur. [`painted.spec.ts`](../../tests/e2e/painted.spec.ts) measures words against the painted pixels in all three styles, all three worlds and all four lights, on the signed-out cover at five widths too.

## The River chart
The [River chart](../../src/design-system/Current.tsx) carries data and has its own native slider and text equivalents.

## Home layers

`public/art/mist.webp` and `public/art/ripples.svg` were generated for this project from code, without an image model or an outside source. Both serve as masks and take their colour from the tokens of the hour.
