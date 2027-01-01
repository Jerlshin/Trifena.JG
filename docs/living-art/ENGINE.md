# How the atmosphere works

## Ownership and persistence

The cover and the authenticated workspace use the same [theme resolver](../../src/core/theme/useTheme.ts), [landscape](../../src/design-system/Landscape.tsx), [prints](ART.md) and [tokens](../../src/design-system/tokens.css). Core decides what to show. The design system draws it. An individual module never reads device time to pick a colour or downloads its own sky.

| User choice | Stored in `UserPreferences` | Resolution |
| --- | --- | --- |
| Natural, Artistic, Painting | `artStyle` = `natural`, `artistic` or `painting` | Optional. Without a saved choice it is `firstStyle`, Natural. |
| Colours, Texture, Frames | `artColour`, `artTexture`, `artFrame` = `match` or a style | Optional. `match`, like a missing value, goes with `artStyle`. It is stored in words because a field that is only left out of a patch is never cleared. The root carries the result as `data-colour`, `data-texture` and `data-frame`. Smooth is `surfaceStyle` = `studio` and wins over every texture. |
| River valley, Love letter, Open coast | `artWorld` = `river`, `letter` or `coast` | Optional. Without a saved choice the place is `firstWorld`, the River valley. A saved choice is never changed. |
| One of six accents | `accent` | First setup suggests plum for the letter, sage for the river and slate for the coast, until someone picks one. Changing the place later takes the accent along while it is still the suggestion, and leaves a colour someone picked alone. |
| Morning, Golden hour, Evening, Night | `themeMode` = `light`, `golden`, `evening`, `dark` | Each keeps a fixed phase until the next explicit change |
| Device | `themeMode` = `system` | Follows the OS light or dark preference and subsequent changes |
| Auto | `themeMode` = `auto` | Profile IANA time. 05:00 Morning, 16:00 Golden hour, 18:00 Evening, 21:00 Night, or the hours in `lightHours`. Runs once a minute and on visibility changes. No location lookup. An unrecognised saved zone falls back to UTC. |
| Paper, Soft wash, Illustrated | `richness` = `paper`, `wash`, `full` | Optional, defaults to Illustrated. Background strength 0, 0.42 or 1. Paper suppresses decorative cuts, pointer effects and ambient motion. |
| Immersion | `immersion` = 0–100 | Exact strength of the picture. 0 is Paper. |
| Scenery switches | `artHidden` = a list of `shore`, `mist`, `birds`, `petals`, `ripples`, `borders`, `ornaments`, `drawings`, `depth` | Names what is left out. The root carries the list as `data-hide`, and the stylesheet hides the layer. `ornaments` and `depth` are left out by their views, so nothing is measured or tracked for them. |
| Flowing, Slower, Still | `artMotion` = `flowing`, `slow`, `still` | Slower doubles the length of every drift. Still stops what moves by itself and what follows a pointer. |
| Linen & ink, Smooth | `surfaceStyle` = `linen` or `studio` | Fine fibre and curved paper, or a smooth surface with smaller corners |
| Compact, Balanced, Spacious | `density` = `compact`, `balanced`, `spacious` | Changes related spacing and insets. Active Scene density and accent take precedence until the person leaves the scene. |

1. [SignInScreen](../../src/core/auth/SignInScreen.tsx) starts with the device's light or dark appearance. A visitor can audition the three styles, three worlds and four phases. The next print is decoded before the page turns to it, for at most 700 ms. Only the in-memory preview crosses into [first setup](../../src/core/onboarding/OnboardingFlow.tsx) on the same page. The example notebook and habit actions are temporary. A returning account keeps its stored choices.
2. [Boot](../../src/core/theme/boot.ts) applies remembered preferences before the workspace settles. [Workspace](../../src/app/Workspace.tsx) takes over once onboarding is complete. The resolver writes `data-art`, `data-world`, `data-hide`, `data-pace`, `data-light`, `data-theme`, `data-richness`, `data-surface`, `data-density`, `data-serif` and `data-accent` on the document root. Scale and browser theme colour update alongside. Morning and Golden hour use the light contrast family. Evening and Night use dark.
3. [Studio](../../src/core/theme/Studio.tsx) is loaded through the shell's existing deferred view mechanism. The toolbar and Settings render the same controls: a live page in small, [Stage](../../src/core/theme/Stage.tsx), beside one subject at a time. Art, Light, Feel, Scenery and Controls are in both. Settings adds Dashboard and Region through `more`. Each different selection saves a small preference patch through the existing session and outbox. Done closes the sheet. A Scene override is explained in the controls. No new collection, per-tick preference write, listener or remote asset API is involved.
4. The palette never gates a record. `Spaces` still owns the active identity, permitted modules and contexts. The scope banner, name, glyph, permission checks and scope colours remain distinct. Switching space remounts the subtree. Never give a private record or audience-spanning container a shared transition name.

## Painting with CSS

`--letter`, `--river` and `--coast` name the local print for the style and hour, upright below 768px. `--plate` selects the world. Each of the four hours is a print of its own, so no colour film lies over a picture. `--paper-sky`, `--shade`, `--ink-sky` and `--water` are set for each world and hour from that print, and glass, ink and water are mixed from them. The Love letter and the Coast also tint the working surfaces, at the same luminance as the tones they replace. The landing cover uses the whole plate and a typographic clearing. In the workspace the fixed landscape uses a masked upper impression and a quieter lower crop. Both reference the same asset. The crop is independent of document height, so 1,000 rows cannot stretch the image. A missing optional print leaves the coloured ground intact. The signed-in Home is the exception: its landscape runs the full height of the page, as [Home](HOME.md) describes.

Keep `--ink-sky` on `--paper-sky` or the shaded side of the landscape. Put general reading and controls on `--paper-wash`, `--card-stock`, `--bg-surface` or `--bg-elevated`. A chart may use `--water` for a single trace. Use the numbered series for comparisons. Leave `--sun` to small marks and give a control such as the River thumb a contrasting outline. Use `--scope` and its background exclusively for the audience. An accent is a personal preference, never a permission signal.

No print is part of the install precache. The browser requests one when a surface shows it. Once the app has been open for five seconds, [`useKeptPrints`](../../src/core/theme/plates.ts) asks the worker to keep the four hours of the chosen world and style in the shape of this screen, so the light can change offline. It does nothing when the device saves data. [Vite's worker configuration](../../vite.config.ts) keeps twenty prints in `prints-v1`. The picker in the studio and in first setup reads one small sheet for each style, `proofs.webp`. All three are precached and cost no full print. On a cold offline device an unseen print may be absent until connectivity returns. No download blocks interaction. The [bundle check](../../tests/bundle.mjs) guards print sizes and precache exclusion.

## Geometry

[Flow](../../src/design-system/Flow.tsx) wraps the existing sort context. Preserve the direct `.tiles > .tile` relationship. With columns, observe each border box and span `ceil((blockSize + bottomMargin) / gridStep)` tracks. The track is four CSS pixels. The card itself stays at its intrinsic height. Browser grid placement preserves source order. The observer corrects for lazy content, fonts, editing and manual resizing. Without observation, cards remain top-aligned in ordinary grid rows. Below 768px, disconnect the observer and let the phone use normal vertical flow.

The Dashboard uses two free columns with their own offsets from 1200px. [Home](HOME.md) describes its widget forms. Dashboard placement IDs, sizes, Scene layouts and viewport keys remain compatible with existing preferences. A size still reaches its widget. Height follows the rendered content. To offer a larger widget, give the extra space an actual use such as a short second series or a second upcoming day. The default `Print` sits beside a direct h2, optionally preceded by an eyebrow. A toolbar, loading state, sharing summary or active drag takes priority. In a normal module, select `page showcase` and place `Heading` beside one `page-stock` body. Notes demonstrates two independently sized surfaces. The legacy page rule in [workspace.css](../../src/design-system/workspace.css) keeps existing pages on a common backing during migration.

## Presence

| Event | Response | Boundary |
| --- | --- | --- |
| Pointer across a print | Sample the latest position on the next animation frame. The print moves at most 6px horizontally and 4px vertically. A warm light follows. | Decorative layer has no hit testing or accessible name. Clear work on exit, cancel, blur or preference change. |
| Near Quick capture or the main cover action | Move the inner glyph up to 3px per axis. Measure the button once on entry. | The hit target and focus ring stay still. No per-frame React state for the sky. |
| Touch | Respond to the contact point and release on lift. Ignore touch moves over the landscape. | Ordinary scrolling belongs to the browser. Only the visible grip owns a sheet pull. |
| Sheet | Float in on a short vertical spring. A pull beyond 76px dismisses. Smaller drags settle. | Escape, close button and grip activation remain available. Restore the opener when still connected and focus is free. Respect visual viewport height and safe insets. |
| Public scene | A React view transition turns the landscape. While it turns, the words, the header, the controls and the falling light are named too, because the browser lays a named layer over the whole page. | Keep private page content out of the effect. No requirement for browser transition support. |
| Route and tab | Settle by a few pixels. The selected tab marks its position. | Keyboard navigation focuses the workspace. Keep colour and text changes immediate. |
| Quiet mode | Reduced motion removes ambient, pointer and CSS movement, skips the cover transition and the sheet entrance. Low-Battery Mode suspends the landscape. | Native controls, reordering alternatives, explicit checks and visible selection stay available. |

Use `--tap` for small responses, `--reveal` for content, `--draw` and `--unfold` for the landscape. The longer `--drift` belongs to the decorative lights in Illustrated. Only animate transform and opacity. The gradient, grain and crop are static. No blur over moving content.

## Accessible data

[Current](../../src/design-system/Current.tsx) receives already-filtered recorded days in display order. Its banks expand with the count relative to the largest day, with equal space per recorded day. The range exposes the date and count through `aria-valuetext`. There is no slider with fewer than two days. The River keeps upcoming moments in Stream and limits Story Mode to past and present. The habit widget renders fourteen marks from existing consistency data. Height distinguishes a rest from zero completion, and the accessible description enumerates each day. Monetary figures continue to come from the shared integer-unit engine.

Run the palette tests, automated axe checks and the [review checklist](HANDOFF.md). Automated contrast tests cannot certify text over a painting or every user-entered string. Inspect the extremes by eye and on real devices.
