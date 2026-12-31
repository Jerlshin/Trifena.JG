# Visual pass 1 of 4: Habits, Tasks, Goals, Time

Branch `feat/visual-pass-1-momentum`, from `b5b6627`. Not merged, not deployed. No new field, query, listener, route or dependency.

## What changed

**Habits: a morning tray.** The lead ring is made of beads, one for each habit in the order of the day. A bead fills as its habit does, a rest is a small stone, and a small sun stands beside the next one (`Tray.tsx`). The two weeks are one thread through the kept days, with the chosen day as a soft band. Parts of the day have their own light. Together shows a ring and a name for each person.

**Tasks: a clear desk.** Rows sit on ruled paper with one margin line. The time leads the quiet line, and high priority is an exclamation mark inside the circle as well as in words. Board cards give the words the width, and Done lies flat on the desk. The panel beside the list is plain paper, with the capacity edge lying down. An open task begins with its title, then notes, steps, when, and where it belongs. Focus is one day of light: the sun crosses an arc while the session runs (`Arc.tsx`).

**Goals: a path up a hill.** Every goal is drawn as a hillside: solid where someone has been, dotted ahead, milestones as stones (`Hill.tsx`). The hill is not a chart. It shows before and after, and the chart below it still knows the days. The reason stands under the title in its own voice, the daily step comes before the chart, history takes one line for each entry, and in a circle the links form a thread.

**Time: an almanac.** A countdown has a dial of the year with the way from today to the day (`Dial.tsx`). The agenda hangs on one thread, with a sun at what is happening now, and what is over grows quiet. The week has fainter lines and a lighter today. All tabs fit on a phone. The spoken names of agenda entries are unchanged.

## Where styles went

The fence says not to touch `src/design-system/*`. AGENTS.md and `check:design` allow CSS nowhere else. The four files that belong to these modules were therefore changed, and nothing else in that folder: `life/habits.css`, `life/tasks.css`, `life/goals.css`, `life/time.css`. No token was added.

## Verified

On this branch, on 31 December 2026, on a machine that was busy with the other passes (load above 20).

| Check | Result |
| --- | --- |
| `npm run typecheck`, `lint`, `check:deps`, `build` | No errors, warnings or violations |
| `npm run test` | 2,310 of 2,311 passed. See the two tests below |
| Browser specs of Habits, Tasks, Goals, Time, the shell, design, places and atmosphere | 109 of 121 passed. The other 12 stop at a changed reference picture. With updated pictures all 12 pass, so what they check afterwards holds as well |
| axe, WCAG 2.1 AA | No violation in the four modules at 390 and 1440 in morning and night light, and at 820 in morning and evening light |
| Console, page errors, sideways scrolling | None in the same visits |
| `npm run audit:bundle` | Stops at "Missing Firebase project", because this worktree has no environment file. The first download adds up to 154 KB of the allowed 160 KB |

Not run, as the brief asks: Firestore emulator suites, deploy. Also not run: `test:speed`, whose timings mean nothing on a busy machine, and a real phone.

**Screens looked at** with a year of sample data, on port 4171: Habits (check in, one habit, step runner, graphs, log, Together), Tasks (Today, Upcoming, Inbox, Board, Logbook, plan, focus, open task, circle), Goals (one goal, linked goal, Overview, review, circle), Time (Agenda, Week, Month, Countdowns, event, new event, circle) and Home.

**Two tests that lose a race on a busy machine**
- `goals-desk.test.tsx` waited 80 ms and then looked. It now waits for the text. What it asserts is the same.
- `insights-shell.test.tsx`, "opens what a line only looks up", fails in the same way on `b5b6627` without this pass. It belongs to another module and is untouched.

## For the Final Integrator

**Reference pictures.** Not updated here, because Home shows all four passes at once. After the merge, review and update these 36: `design.spec.ts` home and habits, `places.spec.ts` tasks, board, goals and time, each at 390, 820 and 1440 in light and dark. No picture of another module moved.

**Shared improvements that would help all sixteen modules**
1. `Ring` draws a dot at zero, because of its round line end. At zero it should draw nothing.
2. `Heat` and `Curve` have a slider as wide as the page under a few small squares. It should be as wide as what it moves through. Goals limits it locally with `.goal-weeks`.
3. The last label of a chart axis is cut at the right edge, and the first at the left on a phone (Logbook).
4. `Spans` puts its row names in white boxes on a phone. They show on tinted paper.
5. `WeekGrid` breaks short words in narrow blocks ("Dent-ist") and shows the seven days twice on a phone.
6. An upright `Gauge` needs about 14 rem for its key. Beside a list, the key belongs under the scale.
7. `RecordFoot` centres "Look for links in other modules" while everything around it starts at the left.
8. On a phone, the round compass button covers the end of a row just above the dock.
9. The arc in `Arc.tsx`, the dial in `Dial.tsx` and the hill in `Hill.tsx` belong to one module each. If another pass drew something similar, compare them before one moves into the design system.
