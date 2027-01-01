# Home, one painted scroll

The signed-in Home is a single picture that a person walks down. It opens in the sky, passes the hills and still water, and ends on the near bank. What somebody keeps lies in that landscape, each thing on the material it belongs to.

[Bars and dock](../personal-os/RELEASE-REPORT.md#bars-that-step-back) · [Engine](ENGINE.md) · [Verification](../transformation/FINAL-VERIFICATION.md#home-sanctuary-and-receding-bars--1-january-2027) · [Tests](../../tests/e2e/sanctuary.spec.ts)

## The picture

[`Landscape`](../../src/design-system/Landscape.tsx) with `scroll` paints the full height of the page. The horizon fades into the [middle landscape](ART.md), which runs on behind the widgets down to the water. Each world ends with a different painting below the last widget. The height of that painting and the space reserved for it share `--bank-clearance`. Mist, ripples, birds and petals are separate layers. Reduced motion stops them. Each can be switched off under Scenery in Art studio.

[Ornaments](../../src/design-system/Ornaments.tsx) measures the rows when their boxes change size. It uses the distance from a shorter widget to the bottom of the tallest widget in that row. A gap of at least 72 CSS pixels can hold an ink drawing. The layer ignores pointer events and assistive technology. It adds no scroll listener and changes no grid dimensions. It leaves during arrangement and on a single column. The borders are three vertical masks from `scripts/prints.mjs`. These stay in the outer margins even on phones. Paper and Sanctuary hide the artwork.

Movement uses `transform` and `opacity` only. Scroll-linked depth uses CSS scroll timelines where the browser has them and stands still elsewhere. Reduced motion, Low-Battery Mode and Quiet richness stop all of it.

## The opening

The greeting, the hour and one verse stand in the open sky without a box. The hour follows the light chosen in Art studio. When light is automatic it follows the person's settings. The verse is the person's own, from Scripture. A reference saved without words or a reflection appears once, with the edition and Reflect underneath. When there is no verse, [`blessingFor`](../../src/core/canvas/blessings.ts) gives a short original line that changes with the local day and the light. The app never supplies a Bible text.

## Daily order and navigation

[`homeOrder`](../../src/core/canvas/order.ts) brings Habits, Focus, 10-Second Check-In and Body to the front of a starter layout and places Insights last. It leaves Scenes and rearranged layouts in their saved order. Opening Home saves nothing. Customizing starts from the displayed order and changes only the current device layout.

Widgets share column edges, row starts and a top-right entrance. The rings in a habit row sit level even when names wrap, and each available rest action says Grace. Partial totals in Insights open to explain what is missing and how to count it.

No band, blur or fade lies over the page at either edge. The Horizon Bar, the dock and the dial carry their own contrast through a dense fill, a hairline rim and a close shadow, so the picture and the widgets stay sharp around them. The end of the page scrolls clear of the dock, and keyboard focus scrolls clear of both bars. Neither bar changes the positions of the widgets as it comes and goes.

## One hand, many materials

Every widget starts with a [`Crest`](../../src/design-system/Crest.tsx): an eyebrow, a title in Fraunces and one way in. Below that it follows its room.

| Rooms | Material | What a person can do there |
| --- | --- | --- |
| Habits | Hollow glass stones in a clear current | Keep a habit, or take Grace |
| Tasks | An ink stroke on the open page | Finish a task, or write one on the line below |
| Body | A glass vessel and last night's sleep | Add 250 ml |
| Journal | A wash of colour that takes the chosen mood | Check in, then write one line |
| Notes | A ruled leaf with a turned corner | Write. It saves by itself |
| Money, Insights | A gold horizon line and set figures | Read, or count what is missing |
| Goals | An arched window with a path to the next milestone | Open the goal |
| Time | A dial that shows how near the day is | Open the event |
| People | Portraits with a warm glow when a hello is due | Note that you spoke |
| Travel | A ticket with a stub | Open the journey |
| Upkeep | A stem whose leaf shows how fresh the work is | Mark it done |
| Library | An open book with a ribbon | Set the page |
| Hearth | A laid table with a linen edge | Tick the list |
| Decisions | A fork in the path | Open the question |

The forms live in [`home.css`](../../src/design-system/home.css) under `data-form`. A widget never styles itself. Forge tools take the form `crafted`. Every widget holds its form at all five sizes.

## The stones

The crest holds the day: a ring with one bead for each habit, how many are kept and what comes next. The light in the current has come as far as the day has. A stone fills with water by the amount recorded and becomes solid once kept. The seven small stones under it are the days before today. A missed day is an open ring, never a warning. Holding a stone rests the habit, and Grace is the named way to do the same. When everything is kept the pool is lit from below.

## Quiet rooms

An enabled room without records takes no space on the page. [`standingOf`](../../src/core/canvas/quiet.ts) decides from the index already on the device, so it costs no read. While the answer is unknown the widget stays where it is. A quiet room appears as a seed on the near bank. One tap opens its first form, and the saved record brings the widget onto the page. Instruments such as the scratchpad are useful while empty and never become seeds. In Customize all widgets return to the grid.

## Rules for the next change

- Put text on the open page only within its pool of mist. Measure contrast on the painted pixels in all four lights and all three worlds. Axe cannot read a picture.
- Keep the first screen free of anything that waits.
- Give a new room its own material in `home.css`, and an `instrument` flag only if it is useful with nothing in it.
- Check a widget at 1×1, 2×1, 2×2, 4×1 and 4×2, full and empty, on all three target sizes.
