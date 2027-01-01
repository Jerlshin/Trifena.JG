# The living artwork

**Trifena is a field journal left open beside a window.** The lake, the valley or the coast belongs to the room. The marks on the page belong to the person. Opening a wallet, finding a line in a notebook and returning to a habit should feel like reaching across the same desk.

[Home](HOME.md) · [Implementation](ENGINE.md) · [Prints and prompts](ART.md) · [Continuation brief](HANDOFF.md) · [Verification](../transformation/FINAL-VERIFICATION.md#living-art-branch)

[![Golden light on the coast, with a new account](../../tests/e2e/atmosphere.spec.ts-snapshots/1440-light-coast-darwin.png)](../../tests/e2e/atmosphere.spec.ts-snapshots/1440-light-coast-darwin.png)

## The composition

Begin with the first action. A fresh notebook offers a question and a pen. A first wallet asks for one starting balance. A busy day shows the next few things a person can actually do. Cut information that belongs to another moment. Sharing setup moves into Module options, while the audience, the actual permission and the save state remain visible where a person writes.

1. **Distance.** Let the sky run beneath the shell. Keep the disc and the most detailed drawing to the right. Leave the left luminous at dawn and deeply shaded at night. The foreground returns at the bottom of the window, so the print survives a scroll. Never put a busy pattern under body text.
2. **Middle distance.** Use one working sheet for a sequence. Give independent objects their own edges only if the person can act on them independently. Frame with a soft cast shadow, a fine inner rim and room to turn a corner. Skip nested shadows. Let long lists use space, alignment and a quiet rule.
3. **Near.** The smallest strokes carry the identity. A folded corner on a date, a quill over the scratchpad, a mark of sun at the start of the day. Each drawing must fit an unoccupied margin. Remove it when there is an action there. Paper hides the prints and the drawings. A graph must still communicate its values.
4. **The person.** Let the name or chapter title take the expressive italic. Set the rest of the sentence quietly. Reserve uppercase for short wayfinding cues. Keep controls in DM Sans, figures tabular and amounts signed. Follow the user's choice of headings and font size.

The original private, partner and circle colours are a separate vocabulary. Write the audience in words and keep its icon. Glancing at a different world or light should never feel like switching accounts.

## Scale and rhythm

| Part | Measure in the design system | Reason |
| --- | --- | --- |
| Navigation | Expanded rail 14.5rem, tablet 6.65rem through 1050px, folded 4.8rem | Show labels on tablet. Only the icon-only rail repeats names in hover hints. |
| Workspace | Up to 91rem including edges. Regular page 72rem, broad page 82rem, River 65rem | Keep the first action within a comfortable eye movement of the title. |
| Outer edge | `--edge` 1.25–4rem, phone `--space-3` | Align the toolbar and first content column. On phone leave room for the floating dock and device insets. |
| Intervals | `--unit` 0.25rem, `--breath` for related controls, `--inset` for a new group, `--tile-gutter` for separate objects | Spacing preference changes the interior. Protect the target size and reading order. |
| Chapters | `--heading-space` 8–10rem, phone showcase minimum 7rem, dashboard `--horizon` 11–18rem | Let controls wrap to a second line. Leave sky beside the action. |
| Prose | `--measure` 64ch, line height 1.8, index 26% with 13rem minimum on wide layouts | The page grows with the text. On narrow screens the index can fold away. |
| Forms | First wallet 29rem maximum with a separate 20rem introduction. Dialog up to 35rem | Group related fields, use a visible label and a full touch target. On phones remove duplicate art before squeezing a field. |
| Interaction | `--touch` 2.75rem, `--control` 3.125rem, `--focus-ring` | Controls remain usable when the interior gets more compact. Keep focus clear of sticky navigation. |

The dashboard spans four tracks from 1200px, two from 768px and one below. Two-track widgets consume one of the two tablet tracks. Wide widgets cross both. Each widget ends after its own last action. The small discrepancy between neighbouring bottom edges is intentional. Avoid equal heights, fixed aspect ratios and backfilling earlier gaps with later records. The arrangement someone saved and the order read by a keyboard user must agree.

## Five tests of character

| Place | Intent | Visible proof |
| --- | --- | --- |
| Dashboard | Give every day a date, a human greeting and a few useful things within reach. Let an empty widget end with its invitation. | [Populated](../../tests/e2e/design.spec.ts-snapshots/1440-light-home-darwin.png) · [Phone](../../tests/e2e/design.spec.ts-snapshots/390-dark-home-darwin.png) |
| Notes | A book opening to a ruled manuscript. Search lives in a separate index. Read mode gives the title back to the page. | [Writing](../../tests/e2e/design.spec.ts-snapshots/820-dark-notes-darwin.png) · [Blank](../../tests/e2e/atmosphere.spec.ts-snapshots/390-light-fresh-page-darwin.png) |
| Money | Give the balance one clear priority. Let the landscape fade before the supporting figures. Keep the statement precise and easy to scan. | [First wallet](../../tests/e2e/atmosphere.spec.ts-snapshots/390-light-wallet-darwin.png) · [Statement](../../tests/e2e/design.spec.ts-snapshots/1440-dark-money-darwin.png) |
| Habits | A day strip, one progress mark and individual actions grouped by the time they belong to. Rest has its own shape. | [Check in](../../tests/e2e/design.spec.ts-snapshots/1440-light-habits-darwin.png) · [History](../../tests/e2e/design.spec.ts-snapshots/820-dark-history-darwin.png) |
| The River | A day with many moments makes the river wider. Travel backwards one recorded day at a time, or read a chapter in chronological order. | [Stream](../../tests/e2e/places.spec.ts-snapshots/820-dark-river-darwin.png) · [Story](../../tests/e2e/places.spec.ts-snapshots/390-light-story-darwin.png) |

## A practical critique

Start in [daylight](../../tests/e2e/design.spec.ts-snapshots/1440-light-cover-darwin.png) and return at [night](../../tests/e2e/design.spec.ts-snapshots/390-dark-cover-darwin.png). Find the audience, say what the page is for, then perform its main action without a mouse. Turn the richness down to Paper. If the hierarchy disappears, repair the type and spacing. Set spacing to Spacious, use a long title, and repeat with the virtual keyboard open. A focus ring hidden by a dock, a label touching an illustration or a disabled module peeking out through a shortcut counts as a failed review.
