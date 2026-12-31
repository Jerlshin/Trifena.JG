# Pass 3: Money, Insights, Body and Library

Branch `feat/visual-pass-3-clarity`. For the Final Integrator.

## What changed

**Money, a private bank statement**
- The overview is shorter. The month, pace, categories and trips come first. Net worth, in and out, the next 90 days and months of cover are now one section, "The longer view", which answers one question at a time over the full width. Month ends are still noted whichever question is in front.
- Wallets look like cards: a mark for the type, the balance, its value in the home currency when it is a foreign one, and a small line over 14 weeks taken from the entries already loaded. A bar above them shows the share of each currency. It disappears when amounts are hidden.
- Activity is still one table. Each day is named once, with what it came to. On a phone an entry takes two lines instead of four.
- Budgets are envelopes and say first what is left. Bills carry the day they are due as a calendar leaf. A settlement shows who pays whom.
- On a tablet the month uses the full width, and Next, Lately and Budgets stand below it.

**Insights, an observatory**
- A finding shows the two averages from its sentence as bars drawn from zero, solid and woven. A small difference therefore looks small.
- Measures: what is pinned leads, the rest is quiet. Without a pin the first measure leads.
- The weekly digest is a magazine page: masthead, lead story, columns, and the reader's own line as a quote.
- Life areas has the areas as a list beside the shape on wide screens. Below 1024 px the shared radar offers its own list, so this one is hidden.

**Body, a fine instrument**
- The night leads the day: one bar across midnight over the usual window. It moves with the wheels before anything is saved. Someone who sleeps by day gets a longer axis.
- Water is a glass that fills towards what is usual. Movement shows seven days. A day without a note is an empty line, and rest is a dot.
- "Only you can see this" stands at the top of every tab.

**Library, a reading room**
- The book in hand is large, with a ribbon. The others wait beside it.
- Finished works are cloth spines on a wooden board over the full width, lit by a lamp in the evening. Lists show the same spine in small.
- Tags are offered as themes under the search. Quotes hang on cards, and "To a note" hands one to Notes with a link back to the work.

No stored data, schema, query, rule or dependency changed. Nothing reads more documents than before.

## The fence

Module styles can only live in the design system: `check:design` rejects a class that is drawn anywhere else. So the styles are in the four files that each serve one of these rooms, `src/design-system/life/{money,insights,body,library}.css`. No other design-system file was touched, and no token was added.

`life/body.css` also draws the check-in of the Journal (`.check-in`, `.choices`). Those rules are unchanged.

## For the Integrator

1. **Spine titles are cut in the shared shelf.** `charts/shelf.css` gives `.spine > span` a `padding-block`. The text runs vertically, so that padding is horizontal and pushes titles off a thin spine. It should be `padding-inline`. `life/library.css` corrects it inside `.finished-shelf` only. Other users of `Shelf` still have it.
2. **`.library` in `base.css` and `modules.css` belongs to Notes.** It limits the height on phones. Do not use it on the Library page.
3. **`.envelope` in `places.css` is the sealed letter.** Budgets use `.plan-envelope`.
4. **`.tabs` does not shrink.** Inside a flex row it can push a phone page sideways. `.longer-head > .tabs` allows it to shrink and wrap. That could become the default.
5. **Quick capture can ignore Enter.** `journal.spec.ts`, "a line from the palette is added to the page that is open", fails now and then on a busy computer. Unmodified `main` failed 6 of 16 repeats under load and passed 16 of 16 when it was quieter. From reading `CommandPalette.tsx`: `commitOmnibox` returns without a word when Enter comes before the modules' readers have loaded. The words stay in the field, but nothing is saved. A quick writer could meet this too, so the palette needs the fix, not the test.
6. **Reference pictures.** 34 pictures were renewed, all of Money (`money`, `ledger`, `entry`), Body, Insights and Library, and each was looked at. No other picture changed and no threshold was raised. After the four passes are merged, run `design` and `places` again, since other passes may change what surrounds these rooms.
7. **Bundle check.** `tests/bundle.mjs` stops at "Missing Firebase project" in this worktree, which has no `.env.local`. With that one assertion left out it passes: the shell is 154,411 B of 160,000 B. Run it as it is on `main`.
8. **The close button of a sheet can wrap.** On a phone, a long record title such as "A Field Guide to Slow Rivers" pushes the close button to a second line. The header belongs to the shared `Sheet`.
9. **Labels in the 90-day forecast touch the line** where bills fall close together. The chart is shared.

## Verified

In the sandbox on port 4173:

| Check | Result |
| --- | --- |
| Typecheck, lint with the design contract, dependency rules, build | no errors, no warnings |
| Unit tests | 2,311 passed |
| Whole browser suite | 373 of 374 passed. The other one is item 5 |
| Speed checks | 9 passed, limits unchanged |
| axe, WCAG 2.1 AA | no violations in the four rooms |

After the whole suite and the speed checks, one thing changed: Budgets on the tablet overview now uses the full width. The static checks, the unit tests and the 98 browser tests of the four rooms, the stories and the reference pictures were run again after it, and all passed.

Looked at, on the final build: every tab of the four rooms at 1440, 820 and 390 px, in daylight and in the evening, and the settlement in a circle. These were contact sheets of full pages, so small details at 1440 px were seen reduced. Forms, open records, the books report and the longer view were looked at in a selection of sizes.

The console was clean apart from the exchange-rate requests that the tests block on purpose.

Tests: `insights-shell.test.tsx` waited a fixed 300 ms for a module to load and failed on `main` too on a busy computer. It now waits for the button itself. `insights.spec.ts` now covers all six combinations of size and light instead of four. `money.spec.ts` covers the longer view, the books and the settlement. `clarity-pictures.test.ts` covers the wallet line, the hours of a night and the two averages of a finding.

Not checked: a real phone, a page on paper, and the Firestore emulator, which this pass was told not to run.
