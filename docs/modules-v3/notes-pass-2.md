# Visual pass 2: Inner Sanctuary

Notes, Journal, Scripture and Decisions, on `feat/visual-pass-2-sanctuary`. No field, query, rule or dependency was added. No Bible text is bundled and no Bible service is called.

## Where the styles are

The brief fences off `src/design-system/*` and allows module-local styles. `AGENTS.md` section 7 and `npm run check:design` accept module styles only in `src/design-system/life/<module>.css`. This pass therefore changed four files there, `notes.css`, `journal.css`, `scripture.css` and `decisions.css`, and nothing else in the design system.

## What changed

**Notes**
- Title, tools and text share one column of 41rem. The title wraps.
- Folder, tags, links, sharing and sealing moved to a separate sheet below the page.
- Tabs and tools take one line, and the tools stay in reach while scrolling. With a finger the keys are 44 px wide.
- Sealing is a letter: an envelope, the day it opens, a flap that closes and wax that presses. Only the letter just sealed moves. Opening lifts the letter out.
- In Sanctuary Mode the filing sheet, tools and pin are gone.

**Journal**
- Mood is a row of stones on a thread. Energy is a row of stones that grow. Names are always written.
- The feelings compass has its four directions from 768 px up.
- The week shows a stone for each day. The year has a key with a count for each mood.
- In a circle, answers lie folded until one's own is written, then stand side by side.

**Scripture**
- The portion and the verse of the day open the desk. Plans are ruled lines below.
- Translations are small labels. Five common ones can be chosen with one press.
- Book has a line of its own; chapter, verse and end stand beside each other.
- References hang on one thread, each with its reason under it.
- Practice is one card in the middle, with the coming cards behind it and three marks for the growing pauses.
- The shelf sets its sections beside each other, so the empty right side is gone.

**Decisions**
- The list is a ledger with ruled lines instead of cards.
- The open book has a visible fold. The question's background opens the left page.
- Confidence is six rising steps. What can be undone is a door that is open, ajar or closed. Both always have words beside them.
- Expected and happened share lines. The result is a full, half or empty circle.
- Principles are a page of numbered sentences.
- A graph without enough data is one sentence, not an empty frame. This also applies to the reading days in Scripture.

## For the integrator

1. **People, home card.** The button reads "Spoke today" and is named "Spoke with Amma today". Axe reports `label-content-name-mismatch` at all three sizes in both lights.
2. **`writing.css`.** The one-line tabs and tools are written in `life/notes.css` for `.codex`, `.daybook` and `.decision-book`. If other rooms should have them, move those rules to `writing.css`.
3. **Shared small targets.** Removable tags are 37 px high and switches 28 px. Both pass WCAG 2.1 AA, but are below the project's own 2.75rem.
4. **`Figure` with `need`.** It keeps the full height of the graph in an inline style, so a room cannot shrink it. Decisions and Scripture draw their own sentence instead. A smaller height in `Figure` would let them go back.
5. **Tabs at 320 px.** Long rows of tabs scroll sideways and cut the last word. A fade at the edge would show that there is more.
6. **`journal.spec.ts`, "a line from the palette is added to the page that is open".** It fails in 5 of 16 runs on this branch and in 5 of 16 on `b5b6627`. Enter is pressed before the shared Quick Capture sheet is ready. The words stay in the field, so nothing is lost. The test should wait for the preview first.
7. **`insights-room.test.tsx` and `insights-shell.test.tsx`.** Both wait a fixed time and fail on a busy computer, here and on `b5b6627` alike.
8. **`places.spec.ts`, the River.** One dark 1440 px picture was once taken before every module's days had arrived, so the curve was flatter. It then passed 6 of 6 here and on `b5b6627`. The test should wait for the curve.

## Verified

The app ran in the sandbox on port 4172, in Chromium.

- **Pictures.** A script opened 29 scenes of the four rooms and Home at 1440, 820 and 390 px in Morning and Evening: 180 pictures, each with axe, console and overflow checks. About a third were also inspected by eye, covering every room at every size and in both lights. Sanctuary Mode, the shared question before and after answering, 320 px, and 1180 px landscape were checked separately.
- **Axe, WCAG 2.1 A and AA.** No finding in the four rooms. The one finding on Home is item 1 above. No console errors and no sideways scrolling.
- **Static checks.** Typecheck, lint, design contract, dependency rules and build: no errors, warnings or violations.
- **Unit tests.** All 2,311 pass. Under load only the two Insights tests of item 7 fail now and then. Six tests are new.
- **Browser tests on the final build.** Notes, Journal, Scripture, Decisions and rooms: 63 of 63. Thirteen shared flow suites: 78 of 78. Design, places, personal OS and atmosphere: 54 of 55, the exception being item 8. The suites of the other twelve modules were not run.
- **Speed.** Eight of nine passed at once. "A server that never answers" missed 500 ms on the busy computer on both commits, and passed on both when it was quieter.
- **Reference pictures.** 68 changed. Each shows one of the four rooms, or Notes behind the Horizon menu, Almanac or dial. All were looked at, and no threshold was changed.

## Not verified

- Real phones and tablets, a real on-screen keyboard, and a screen reader.
- `audit:bundle` stops at "Missing Firebase project", because this worktree has no Firebase configuration. Measured without that step, the first load is 154,409 bytes, one more than before and below the limit of 160,000. Each of the four rooms grew by less than 600 bytes.
- The rules and emulator suites were left out, as the brief asks.
