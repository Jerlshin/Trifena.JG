# The river at dawn

Phase A · Identity, interaction and engineering decisions

A river passes through the same valley by day and by night. That continuity is the promise of the product. A person can put away a module for months, make a different arrangement for an evening, or let another person see one part of a life. The underlying history remains theirs.

## Art direction

Three directions informed the decision. A full desk of movable tiles helped explain arrangement but gave every object equal importance. A spare typographic journal was excellent for writing and weak at signalling multiple audiences. A landscape printed above a working page gave the first visit a distinctive horizon, left room for dense work below it and suggested a natural way to change scenes.

The cover uses two original generated woodblock-style landscapes. Gold water, fine ridges and the sun carry the eye from the headline to the scene control. At night the moon occupies the same region. The artwork is separate from the live text. A directional wash gives the heading quiet space. On a phone the landscape retreats beneath the copy. Keep the sun or moon visible when adjusting the crop. The two leaves and rising disc in the vector mark repeat in the app icons. The small landscape inside Empty is a line illustration.

The cover gives way to three working examples. Toggle a module and the preview recomposes. A note survives toggling its module within that visit. A separate consent demonstration publishes only an illustrative count. No visitor data leaves the component. The sign-in action uses the existing auth adapter. Onboarding repeats the art beside the form and the dashboard keeps a narrower dated print. Once the user gets to work the large illustration gives way to rules, useful whitespace and a clearly marked audience.

## Type and geometry

[Fraunces](https://fontsource.org/fonts/fraunces) provides the variable roman and italic faces. [DM Sans](https://fontsource.org/fonts/dm-sans) carries interaction, metadata and numbers. Local Latin WOFF2 files came from Fontsource Variable packages fraunces 6.0.2 and dm-sans 6.0.1. Their OFL texts travel in `public/fonts`. The fallback stacks cover characters outside those subsets. Check non-Latin names and long amounts on the target OS. A preference can replace expressive headings with the sans face.

| Use | Specification | Editing principle |
| --- | --- | --- |
| Cover | Roman 435, italic 385, fluid 5–10 rem on wide screens with separate portrait and phone rules | Keep the two-line reading order. Put emphasis on the second thought. |
| Chapter | `--chapter-title` 2.5–5.6 rem, `--headline` 2.35–4.5 rem | One h1 per task. Keep context in a short eyebrow. |
| Working page | `--subtitle` 1.45–2 rem, `--body` 1 rem, `--small` 0.875 rem | Keep active controls legible when the grid gets dense. |
| Reading | `--reading` 1.1–1.3 rem, `--measure` 64ch | Match input and proof widths. Use intentional line breaks and preserve user text. |
| Figures | Tabular digits on body, controls, dates, outputs and tables | Right-align comparable values. Keep signs and currency visible. Use the shared money formatter. |

One unit is a quarter rem. Use the named scale up through twelve units, with micro and tight offsets for optical alignment. `--breath`, `--fine` and `--inset` respond to density. Choose `--margin` for the workspace, `--gutter` for the public page and `--chapter` between stories. Use the small, medium and large radii at 8, 12 and 20 px. Reserve pills for actions and compact state. A single rule separates siblings. A two-pixel structural rule marks a new section. Elevate only things that can sit above other work, such as a floating sheet. The rail, active note index and plotting axes should read as fixed structure.

## Colour and scope

Warm linen and deep blue-green frame the same page structure. The foreground stays dark spruce by day and warm ivory by night. Studio keeps a cooler surface for people who prefer it. The accent choices are sage, clay, slate, plum, ochre and pine. Each supplies its own background, foreground emphasis and hover behaviour in both modes. Keep chart series independent from personal accent and use consistent slot order across comparisons.

Treat the space as a second channel. Private uses the current accent and lock, Shared profile uses mulberry and a person, Us uses blue and a group. Include the actual name and scope in words. No hue authorizes an action. A gap, rest day or quiet week does not warrant a danger colour. Reserve danger for a consequential action or real error.

The automated contrast test converts solid sRGB channels to linear light and compares relative luminance. It exercises six accents, two surface styles and two modes. Primary type on main grounds must reach 7 to 1. Secondary, muted, accent, scope, status and button pairs in the test must reach 4.5 to 1. Chart strokes against the plot surface must reach 3 to 1. These are pairwise thresholds. Text on art, transparent overlays, focus visibility and perceptual distinction between series still need human inspection. Automated WCAG checks do not certify a complete experience.

## Motion and interaction

| Event | Preset | Meaning |
| --- | --- | --- |
| Hover, press, switch | `--tap` 160 ms | Return a small physical response immediately. Preserve labels while waiting. |
| Mark a selection, reveal a panel | `--reveal` 380 ms, `--ease-calm` | Move attention to the change. The selected tab receives an ink line. |
| Cover | `settle`, `--draw` 600 ms, `--beat` 40 ms | Let the title land before the supporting sentence and action. Never delay interaction. |
| Change time of day | React ViewTransition named landscape, `--draw` 600 ms | Crossfade the same physical place. Keep snapshots confined to this public interaction. |
| Completion and plot feedback | Ring stroke and check, `settle`, `mark` | Give the result a number or text equivalent. No celebration that blocks the next check. |
| Waiting | `breathe`, `--breathe` 1.5 s | Hold the future geometry. Announce a useful status once. |
| Sheet | Spring stiffness 430, damping 34, mass 0.95 | Follow the grip. Release beyond 76 px to dismiss. Keep a conventional close control. |
| Inspection | Spring stiffness 445, damping 40, mass 1 | Approach from the side on wide screens and below on phones. Preserve the underlying task. |

Use MotionConfig with user preference and LazyMotion with domAnimation. Reduced motion suppresses CSS transitions, sorting animation and the cover transition. Keep direct manipulation and state changes available. Reordering starts from a handle, accepts keyboard input and persists on drop. Toasts live above navigation with an explicit dismissal and Undo when a real reversal exists. Keep form failures near the action. Move focus to the workspace on navigation and to each new onboarding heading. Respect a fragment link. Sheets trap focus and close on Escape.

## A common vocabulary for different work

- **Habits** puts dates across the page and completion beside a list. Check marks, ratios, gaps, a rolling curve and a calendar express different time scales. Compare only scheduled activity. Let a quiet date stay quiet.
- **Money** gives one balance visual priority. Rules align its supporting amounts. The ledger uses a real captioned table. On phones identity and amount share a line and supporting data follows. Keep filters and entry controls close to the statement.
- **Notes** pairs a narrow index with a sheet of paper. Reading removes the tools. Writing preserves a visible save state and a place to resolve conflicts. Let the manuscript take the full phone width.
- **Language** uses a verb for action, a noun for destination and a sentence for consequence. Prefer “Choose modules”, “Return to Mine” and “Keep both”. Explain who can see the result before sharing. Say what is safe and what can be tried next after a failure. Avoid schema names, plugin IDs, artificial urgency and guilt.

## Engineering decisions

| Decision | Why it earns a place |
| --- | --- |
| CSS custom properties and generated TypeScript contract | The browser resolves preference, density and audience together. A small generator reads the authoritative stylesheet. Style Dictionary would introduce a second representation for a single web target. |
| Radix, cmdk, dnd-kit and native controls | Keep focus management, command filtering, switches and keyboard sorting. Own the visual treatment. Use ordinary buttons for pressed view choices and real labelled inputs for entry. |
| CSS, React transitions and the existing Motion subset | CSS carries timing and reduced motion. React coordinates the shared public landscape. Motion handles the two springs. A canvas runtime or full animation player would burden the first visit. |
| SVG and HTML | Fixed data shapes, keyboard scrubbing, text alternatives and 40-row activity pages fit the existing chart code and native tables. A general grid or chart dependency would add payload and duplicate accessibility work. |
| Lucide and custom vectors | Keep a common 1.75 stroke and plain silhouettes. Reserve original symbols for the mark and empty illustration. Icons with no visible text require an accessible name. |
| Vite workbench, Playwright, axe and Vitest | The exact same components, fonts and CSS render in the sample and product. Store deterministic browser proofs in the repository. A separate Storybook build would duplicate context and token loading here. |
| Figma and MCP | The plugin directory offered Figma for installation. No connected Figma tools or source file were available. This phase needed executable states, scope changes, offline behaviour and responsive comparisons. The dev-only Field guide is the working reference. No external design account or sync pipeline was added. |
| Biome, dependency-cruiser and a design check | Formatting, graph boundaries, allowed CSS sources, semantic names and a class check without exceptions run locally. The reviewer still decides whether a composition serves its task. |

No runtime package was added. The art and fonts are same-origin, cached by the PWA and covered by existing policy in the repository’s root `firebase.json` and `server/app.ts`. Hono serves WebP explicitly. Google authentication retains its popup policy. There is no new network font dependency, tracker, scheduled service, schema or server-side feature.

See [the final verification](FINAL-VERIFICATION.md) for the migrated views, the enforcement and the release checks.
