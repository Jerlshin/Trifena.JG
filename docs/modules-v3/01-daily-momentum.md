# 01 Daily momentum: Habits, Tasks, Goals, Time

Four rooms that turn a day into progress. Shared contracts (C-n), fixes (F-n) and rules (R-n) are defined in [00](00-master-cohesion-and-architecture.md). In the audits, *checked* means **Run**, **Read** or **Audit** as explained there.

**How the four fit together.** Time says how much room the day has. Tasks fills that room and shows when it is full. Habits are the parts that repeat and need no decision. Goals says why, and moves by itself when the other three do. They meet through measures (C-13), handoffs (C-7) and the shared set of days (C-8). None imports another.

---

# Habits

## 1. Current code audit

**Works, keep.** Four kinds of habit (yes/no, target, limit, routine), one-tap ring with Undo, rest days outside the denominator, one packed document per month with marks that merge per habit and day, a score and time zone frozen into each mark, Together Days in circles.

**Wrong**

| What | Checked |
| --- | --- |
| Together Days reads the 50 lowest summary ids and goes blank after some weeks (F-17) | Read |
| A 3×/week habit kept perfectly scores 50% over seven days ending on a Wednesday | Audit (Run) |
| On 20 January a perfect daily habit shows 67% for 30 days: December is not loaded. No earlier year can be opened | Audit (Run) |
| Pausing removes a habit from the past, and resuming turns the pause into misses. A schedule change rewrites history | Audit |
| Low-battery completions are stored as partial (9 with minimum 3 → 0.33), so they vanish from "kept", summaries and goals | Audit (Run) |
| Tapping the ring of a limit habit that is over its limit clears the count and marks it kept | Audit (Run) |
| Routine ticks are stored by position. Reordering steps changes what was done | Audit (Run) |
| With more than 8 active habits the widget uses 8 arbitrary ones and overwrites the shared summary | Audit |
| `vacationUntil` exists and nothing sets it | Audit |

**Thin.** No manual order, no quota progress ("2 of 3 this week"), no pause ranges, no custom step (+250 ml), no timer, no page for one habit, notes cannot be read back, no Omnibox, no delete.

## 2. Real-world features and journeys

**Phone, five seconds.** Open. The next habit sits in the lead ring, the rest in today's order. Tap: the ring fills, a notice offers Undo, the next habit moves up. For amounts, tap adds the habit's own step (+250 ml, +10 pages). Long press opens Amount, Rest day, Note, Another day.

**Laptop, weekly look.** Left: habits in groups. Right: the chosen habit's page with a year, strength, weekday pattern and notes. Arrow keys move through the matrix, `x` ticks, `r` rests. Editing a week takes under a minute.

**Capabilities**

- **Schedules that match life.** Daily, chosen weekdays, N times a week, every N days, N times a month. Quota habits show "2 of 3 this week". Once the quota is met, other days read "done for this week" and leave the daily ring alone. Weeks follow the person's own first day.
- **Rests and breaks.** A rest day is one tap. A break has a start, an optional end and an optional reason (holiday, ill). Breaks count neither for nor against. Starting a trip offers a break through C-7, never by itself.
- **Changes apply from today.** Editing a goal, schedule or minimum opens a new period. The past keeps the rule it was lived under.
- **Low battery.** Meeting the minimum on such a day counts as kept, everywhere, for good.
- **Timers** for habits measured in minutes: start, pause, stop. Time is computed from the start time, so a locked phone does not matter. One write at the end.
- **Steps with names.** Routine steps keep an identity, so they can be reordered and renamed.
- **Order.** Drag within a time of day, or Move up and Move down in the menu.
- **Strength.** A calm alternative to streaks: each scheduled day moves a 0–100 value toward what happened, with a half-life of 13 scheduled days. One missed day takes about 5 points from a strong habit. Rests change nothing. The longest run is shown once, on the habit's own page, without a flame or alarm.
- **Notes** from any check-in, listed on the habit's page.
- **Delete** through Trash. Marks stay for 30 days and come back with a restore.
- **Omnibox.** `done meditate`, `water 3`, `log reading 20`. Only when the name matches one active habit.
- **Reminders** through `.ics` (C-12): one repeating event per habit, at the time chosen.

**In a circle.** Each member keeps their own marks. Together Days shows a day as full when everyone with something scheduled did it. A person resting is drawn as resting and does not stop the day from being full. A cheer can be sent once a day; the button then says "Cheered", and cheers received are shown.

**Sub-features**

| Flag | Default | Off means |
| --- | --- | --- |
| `anchors` | on | one list, no times of day |
| `matrix` | on | no 7/14-day grid |
| `cues` | on | cue text hidden, kept |
| `lowBattery` | on | full targets always |
| `strength` (new) | on | graphs show plain consistency |
| `timers` (new) | on | minutes typed by hand |

## 3. Visualizations

| Chart | Data and drawing | Interaction and words |
| --- | --- | --- |
| **Lead ring** (`Ring`) | today's credit over what was scheduled today. Quota habits already met are left out | centre: "4 of 6". Label: "4 of 6 kept, 1 resting" |
| **Matrix** | 7 days on phones, 14 from tablet up. Full, part (half cell), rest (dot), not scheduled (blank), not yet (outline). Never red | each cell is a button named "Reading, Tuesday 9: 10 of 20 pages" |
| **Year of one habit** (`Heat`) | 53 weeks. Part credit in three steps, breaks hatched. Any year since the start | arrows move by day, reading out the value and note |
| **Strength** (`Trend`) | 90 days, 0–100, `--water`, with breaks shaded and rule changes as `notes` | "Strength 72, up 8 in four weeks" |
| **Pattern** (`Columns`) | share kept per weekday; second view by time logged | hidden until 28 scheduled days: "A pattern appears after four weeks" |
| **Together Days** (`Heat`) | 14 days, up to a year for owners. One row per person plus the shared row | full day: solid. Someone resting: a ring. A table lists each day |

## 4. Identity and spatial rhythm

A tray by the window with a few round things on it. Circles belong to this room and to no other.

- **Phone.** Date strip, lead ring at 40% of the width, then rows 3.5rem high with their own ring at the right thumb edge. Times of day are quiet small headings.
- **Tablet.** Today on the left, matrix on the right.
- **Laptop.** Today, matrix and a habit page as list and detail. The date strip becomes a week line above both.
- **Movement.** Filling a ring takes `--draw`. When the day is complete the ring stays closed and the heading changes to "That is today." Nothing bursts.
- **Light.** Morning habits sit first in the morning, evening habits in the evening. The group for now is open, others folded.
- **Copy.** "Not yet", "Resting", "Done for this week". Never "missed" or "streak lost".

## 5. Data, rules and performance

**Habit payload, all optional**

| Field | Type | Meaning |
| --- | --- | --- |
| `rank` | number | manual order |
| `by` | integer | step of one tap |
| `stepIds` | string[] | parallel to `steps` |
| `periods` | `{ from, schedule, days, interval, goal, minGoal? }[]`, max 40 | the rule valid from a day. The last one mirrors the existing top-level fields |
| `breaks` | `{ from, to?, reason? }[]`, max 40 | excluded days |
| `perMonth` | 1–31 | for N times a month. `schedule` stays `Weekly quota` for old clients until writers may use the new value |

**Mark in `habitRollups/{YYYY-MM}`, added:** `low?: true`, `done?: string[]` (step ids; `steps` positions are still written), `at?: "HH:MM"`, `secs?`. The score is computed with the low-battery minimum when `low` is set.

**Migration.** Old habits read as one period from `start`. `vacationUntil` is read as a break if present. Existing partial marks from low-battery days cannot be told apart from ordinary partial days, so they stay as they are.

**Paths**

- Check in: one `patch` mark (C-9). No `habitLogs` write any more. One extra write for the summary when shared.
- A person with nothing scheduled writes no summary. A rest day writes `done: 0, total: 0`, which the current rules accept, and the group view reads that as resting.
- Summaries are computed from **all** active habits in the mirror, never from the widget's rows.
- Graph ranges load the months they need through `monthsIn`, across year ends.

**Budget.** Tap: 1 write, or 2 shared. Page: 1–2 months plus 1 listener = 3 reads. 90 days: up to 4 reads. A year: 12, kept five minutes. Together Days: 14 per member. A month with 12 habits is about 86 KB.

**Tests.** Quota on every weekday; ranges across New Year; break in the middle of a week; rule change mid-month; low-battery score after reload; limit over and back; reordered steps; 14 habits and a widget; group with one person resting; two devices ticking different habits offline.

---

# Tasks

## 1. Current code audit

**Works, keep.** Inline parsing with live chips, field-level merge that refuses to overwrite someone else's change, a monthly anchor that remembers the 31st, a calm carry-over list, a board with drag and buttons.

**Wrong**

| What | Checked |
| --- | --- |
| The dashboard loads 6 random tasks, then looks for due ones (F-12) | Read |
| Today, Upcoming, counts and Logbook cover loaded pages only | Audit |
| `Swim 800m tomorrow` disappears (F-08). `constructor` crashes the composer (F-09) | Run |
| A daily task 10 days late needs 11 ticks and logs 11 completions | Audit (Run) |
| Tick, untick, tick counts as two | Audit (Run) |
| Monthly on the 31st, moved to 1 January, skips January | Audit (Run) |
| `Buy sun cream` becomes "Buy cream", due Sunday | Audit (Run) |
| A task in Doing without a date appears only on the board | Audit |
| Completed repeats never reach the Logbook. Undated finished tasks never reach The River | Audit |
| The focus timer counts ticks, drifts in the background and records nothing | Audit |
| An assignee with "contribute" cannot finish their own task | Read |

**Thin.** No time of day, no projects, only daily, weekly and monthly repeats, no undo on completing, no quick reschedule, no search, no editing of subtasks, estimate or area after creation.

## 2. Real-world features and journeys

**Phone, five seconds.** Type `call bank fri 10:00 #admin`, see the chips, Enter. The field stays open for the next one. On Today, tap the circle to finish (Undo for 6 seconds), or swipe left for Tomorrow, This weekend, Next week, Pick a day. The same choices are in the row's menu.

**Laptop, deep work.** **Plan today**, once in the morning. Left: candidates (carried over, due, waiting, undated). Right: today's sheet. `t` moves the selected task over, `j` and `k` move, digits set the estimate. A bar on the sheet's edge fills with estimates and with timed events from Time. Past the free hours it says "about 1 h more than today holds" and suggests nothing.

**Capabilities**

- **Real dates.** Due day, optional time, optional "not before" day that hides a task until then.
- **Projects** as a name on the task, with sections. Typing `/kitchen` picks or creates one. A project page shows open tasks by section and what was finished. Renaming moves its tasks, 50 at a time. No new record type, so nothing to keep in order.
- **Repeats people use.** Every N days, weeks, months or years, on chosen weekdays, "last day of the month", and "N days **after** I finish it". A late repeat moves to its next date from today and logs one completion. Moving one occurrence keeps the rule.
- **Waiting.** A task can wait for someone ("Waiting for Sam"). It leaves Today, shows under Waiting, and comes back when its day arrives.
- **Subtasks** can be ticked from the list, renamed, moved and turned into tasks.
- **Smart filters:** All, Mine (circles), Waiting, No date, Quick (≤ 15 min), by project, tag or area. Combined filters are kept in the address, so a filter can be a bookmark.
- **Search** through every task including finished ones.
- **Several at once:** `Shift` or long press, then move, tag, project, finish or Trash. One Undo for all.
- **Focus.** One task on a quiet page with its notes and subtasks. Time comes from the start time. Stopping adds the minutes to the task. At the end the page says so. There is no sound unless chosen.
- **Logbook** by day, including repeats, searchable, with who finished it in a circle.
- **Links.** `[[…]]` from notes and the title, plus "Add link", without changing the title.

**In a circle.** Assign to one person. They can finish it even without editing rights (R-3). Rows show the assignee, the Logbook who finished. "Mine" is the default filter on phones when tasks are assigned to you. `claim` in the menu sets yourself.

**Sub-features:** `board`, `focusTimer`, `logbook` as today. New: `projects` (on), `planner` (on), `estimates` (on; off hides estimates and the capacity edge).

## 3. Visualizations

| Chart | Data and drawing | Interaction and words |
| --- | --- | --- |
| **Capacity edge** (`Gauge`, vertical) | minutes estimated plus timed events, against free hours set per weekday (default 6 h) | "3 h 40 planned, 2 h in the calendar, about 20 min free". Tasks without an estimate are counted: "4 have no estimate" |
| **Week ahead** (`Columns`) | tasks and minutes per day for 7 days, stacked: planned, repeating | drag a row onto a day, or pick from the menu |
| **Finished** (`Columns`) | per day (30 days) or week (a year) in the Logbook | tap a column to filter the list |
| **Where time went** (`Bars`) | focus minutes by project or area | only with at least five sessions |
| **Project line** (`Meter`) | finished of all in a project | words, no percentage praise |

## 4. Identity and spatial rhythm

A clear desk with one sheet of paper. Straight lines, tight rows, the most text-dense of the daily rooms.

- **Phone.** Field at the bottom above the dock, within thumb reach. Rows 3rem, title on one line, details in one quiet line below. Carried over is folded under the day with a count.
- **Tablet.** List and task side by side.
- **Laptop.** Three parts: filters (narrow), sheet, open task. Plan today replaces filters and task with candidates.
- **Movement.** A finished line is struck through left to right in `--tap`, waits a moment and folds. Dragging lifts by shadow, never by scale.
- **Priority** is a mark in the margin: `!` in ink weight, not red.
- **Empty.** "Nothing due. The sheet is yours." With Plan today.

## 5. Data, rules and performance

**Payload, all optional:** `at` "HH:MM", `from` (day), `project` (≤ 60), `section` (≤ 60), `every { n, unit: 'day'|'week'|'month'|'year', days?, last?, after?: true }`, `moved?: { from, to }` (one occurrence), `waiting` (≤ 80), `doneOn`, `doneBy`, `spent: { [day]: minutes }`, `subtasks[].id`, `soon`.

- `repeat` stays filled with the nearest old value. `every` wins when present.
- The Logbook is built from `activity` and `doneOn` in the mirror: no reads, no extra documents.
- Untick lowers today's `activity` by one and removes `doneOn`.
- `spent` is trimmed to 24 months. Older minutes are added into the first day of their month.
- Completed tasks stay as records. "Tidy up" offers to move tasks finished over a year ago to Trash, after a reminder to export.

**Parser.** Shared readers from C-4. Weekday words count as dates only at the start or end of the text or after "on", "next" or "every", so "sun cream" stays. Matcher and composer call the same function: one truth.

**Rules.** R-3 only. **Measures.** `done`, `tag:…`, `project:…`; series `tasks.done`, `tasks.focus`.

**Budget.** Capture 1 write. Finish 1 (2 with a shared summary). Page about 1 read. Widget: mirror, or in circles 8 by `soon`. Bulk: one write per task, 50 at most per action.

**Tests.** A table of 60 phrases with expected results, including every failing one above. Late repeats. Monthly 31 through February and leap years. "After I finish". Assignee rule. 400 seeded tasks: the widget shows the truth. Timer across a locked screen.

---

# Goals

## 1. Current code audit

**Works, keep.** The measure contract with no imports between modules, reading that never writes, the pace mark, Resting as an honest state.

**Wrong**

| What | Checked |
| --- | --- |
| Editing a goal whose measure is no longer listed silently links it to the first one and resets progress to 0 | Audit |
| "Mark as reached" loses the number of a linked goal, and the page then waits forever | Audit |
| Currency stays after switching to a count: 50 tasks become €50.00 | Audit |
| 80 kg toward 72 is reached at once. Decimals cannot be entered | Audit (Run) |
| The River and the digest use saved progress, so a linked goal at 90% reads 0% | Audit |
| A partner's shared goal shows 0%, because the viewer's own habits are read | Audit |
| Two people ticking different milestones at once lose one | Audit |
| The `horizons` flag does nothing | Audit |

**Thin.** No history of progress at all, no +1, no goals that go down or stay level, no dates on milestones, no view of who contributed, no review.

## 2. Real-world features and journeys

**Phone, five seconds.** The nearest goal is open. `+` adds the usual step (+1 book, +€50) or a typed amount. A linked goal has no `+`: it says "Moves by itself from Habits" and shows the last seven days.

**Laptop, monthly review.** One goal per page: path, forecast, milestones, what moved it, notes. **Review** walks through active goals one at a time: keep, change, rest, let go. Each answer is one key. It takes five minutes and leaves a dated line on each path.

**Capabilities**

- **Three directions.** Reach (0 → 24 books), Come down (80 → 72 kg), Keep (at least 3 runs a week for the quarter). "Keep" shows weeks inside the target.
- **Honest numbers.** A starting value, up to two decimals, money in its own currency.
- **Contributions with history.** Each has day, amount, person, optional note. They can be corrected and backdated.
- **Linked goals** read live. A day's value is saved when the page is open and it changed, at most once a day, so the path has points. If the measure disappears, the goal says so, keeps its last value and offers a new link. It never picks one.
- **Milestones** with a date, an order and a done day. Reaching one is noted quietly in The River.
- **What moves this.** Links to habits, tasks, notes and trips, and Facts for the goal's tag.
- **Forecast**, only with six points over at least three weeks: "At the pace of the last eight weeks, between 3 and 24 March". Never "behind".
- **Horizons**: Quarter, Year, Life, and "This month" once old clients can read it. Filter and grouping work.
- **Reached** is a small ceremony: final number, days taken, one line about what helped. That line can go to the Journal by handoff.
- **Omnibox**: `goal: read 24 books by 31 Dec`, `goal savings +200`.

**In a circle.** One shared total, each person's part visible as a plain list, no ranking. Different milestones can be ticked at the same moment (C-11).

**Sub-features:** `horizons`, `milestones`, plus `forecast` (on) and `reviews` (on).

## 3. Visualizations

| Chart | Data and drawing | Interaction and words |
| --- | --- | --- |
| **Path** (`Trend` with `target`, `notes`) | saved points from start to due. Even pace as a thin line, milestones as stones on it, reviews as small marks | scrubbing reads "14 May: 11 of 24, two ahead of an even pace". Behind reads "3 to go to an even pace", without colour |
| **Forecast** (`Runway`) | range from the middle half of the last eight weekly steps | the range is hatched, and stated as two dates |
| **Horizon line** (`Spans`) | all goals from start to due, grouped by horizon, today marked | tap opens. On phones a list ordered by date |
| **Contributions** (`Bars`) | per person or per month | table with days |
| **Keep weeks** (`Heat`, one row) | weeks inside, partly inside, outside | words per week |

## 4. Identity and spatial rhythm

A path up a hillside. This is the slowest of the four rooms.

- **Phone.** One goal fills the screen, swipe or arrows for the next. Path first, then `+`.
- **Tablet and laptop.** The path spans the page with the goal's title in Fraunces on its left end and the target on its right. Below, two columns: milestones, what moves it.
- **Print** motif `hill`, once, in the header.
- **Movement.** The path draws once. A contribution extends it by the new piece only.
- **Resting** goals lie flat: same page, dimmed line, "Resting since March".
- **Empty.** "What would you like to be true by the end of the year?" One field.

## 5. Data, rules and performance

**Payload, optional:** `direction: 'up'|'down'|'keep'`, `from` (integer), `scale: 0|1|2`, `step`, `perWeek` (keep), `review: 'Monthly'|'Quarterly'|'None'`, `nextReview`, `finish { day, value, line? }`, `milestones[].id`, `due`, `doneOn`, `soon`. `metric` stays; a missing one is kept and flagged, not replaced. Changing between money and counts clears the currency after asking.

**Log** `modules/goals/logs/{YYYY}`: key `{goalId}_{day}_{uid}_{n}`, mark `{ by, add?: integer, at?: integer, note?, kind: 'add'|'reading'|'review' }`. The current value of a manual goal is its starting point plus the sum of `add`. `progress` on the item is still written for old clients and for widgets.

**Migration.** First open writes one `reading` with today's saved progress. "Come down" goals are suggested when a goal is over 100% on its first day; the person confirms.

**Circle measures** read the circle's own records only. A partner's goal shows its last saved value with the date.

**Budget.** Contribution: 2 writes. Page: 1 listener plus 1 log a year = 2–3 reads. Linked measure: from the mirror or rollups, so 0 more. Daily reading: at most one write per linked goal and day.

**Tests.** The three directions with decimals; measure removed, then edited; currency switch; reached with a linked measure; two people adding offline; forecast with too few points; digest and River equal to the page.

---

# Time

Module id `rhythm`.

## 1. Current code audit

**Works, keep.** Yearly repeats with leap days, UTC times in imported files converted to the local day, a calm countdown view.

**Wrong**

| What | Checked |
| --- | --- |
| "Coming up" loads 6 random records and then looks for future ones (F-12) | Read |
| Import keeps 40 events, drops end dates and repeats, ignores time zones, and duplicates on a second import, while reporting success (F-21) | Audit (Run) |
| Export covers loaded rows only and is not valid: no `DTSTAMP`, long lines not folded | Audit |
| The form always opens on Countdown with today's date | Audit |
| `event dentist fri 14:00` is saved with that whole title, today | Audit (Run) |
| Someone with totals only sees an empty calendar | Audit |

**Thin.** No week, month or day view. No end time, place or weekly repeat. Trips, bills, birthdays and due tasks are missing from the agenda, although The River already gathers them.

## 2. Real-world features and journeys

**Phone, five seconds.** Agenda opens on today: what is next, in how long, where. `lunch with Sam tomorrow 12:30` in the field creates it. Tapping an empty hour opens the form with that hour.

**Laptop, weekly planning.** Week view, seven columns, 6:00 to 23:00, all-day row above. Drag to create, drag to move, pull an edge to change length. Every action has a keyboard path: arrows move between slots, `Enter` creates, `Shift` and arrows change length. A side list holds tasks with estimates. Dropping one makes a block that links back.

**Capabilities**

- **Events as they are:** start, end or duration, several days, place, link, note, people, own time zone. A time zone is shown only when it differs from the current one: "15:00, 09:00 in New York".
- **Repeats:** daily, weekly on chosen days, monthly by date or by "second Tuesday", yearly, with an end date or count. Edit one, this and following, or all. Skipped dates are remembered.
- **Everything dated, in one place.** The agenda shows due tasks, trips, birthdays, bills, chores, reviews and reveals through C-8, each with its module's mark. They open in their own room and cannot be dragged. A filter turns each source off.
- **Countdowns** stay, with a horizon line, and count up after the day if wished ("212 days since we moved").
- **Overlaps** are drawn side by side, with one quiet note: "Overlaps with Dentist".
- **Free time**: "Free 13:00–15:30" in the agenda, from events and blocks only.
- **Import** with a preview: new, changed, unchanged, unsupported. Files up to 2,000 events, matched by `UID`, so importing again updates.
- **Export** one event, a filter or all, valid by RFC 5545, with alarms and a stable `UID` (C-12).
- **An honest limit:** no live connection to other calendars. Their servers do not allow a browser to read them, and Trifena has none of its own. The page says this next to Import.

**In a circle.** Shared events show who added them and who is coming (yes, maybe, no). Personal events are never compared across people. "Totals only" shows a page with counts per week.

**Sub-features:** `countdowns`, `ics`, plus `week` (on), `sources` (on; other rooms in the agenda), `blocks` (on; tasks as blocks).

## 3. Visualizations

| Chart | Data and drawing | Interaction and words |
| --- | --- | --- |
| **Week** (`Spans`, vertical) | events solid, blocks outlined, other rooms as hairline rows on top. The current time is a line in `--sun` | full keyboard grid with row and column names |
| **Month** (`Month`) | up to three titles a day, then "+4". Several-day events as bars | arrows by day, `Enter` opens the day. On phones the month is small dots above the day's list |
| **Countdown horizon** (`Spans`) | the next twelve months as a line, distance to scale up to 90 days, compressed after | "Kyoto in 132 days, 19 weeks" |
| **Day fullness** (`Heat`) | hours booked per day over a quarter, five steps | finds quiet weeks. Words: "Lightest week: 9–15 March" |
| **Hours by tag** (`Bars`) | blocks and events of a period | table with hours |

## 4. Identity and spatial rhythm

An almanac. The grid is strict and nearly invisible, the content soft.

- **Phone.** Agenda first. Days as headings in Fraunces, times in a narrow tabular column. A row of seven days on top, swipe by week.
- **Tablet.** Month and day side by side.
- **Laptop.** Week, with month and sources in a narrow left column.
- **Light.** Morning, afternoon and evening bands in the week use the paper tints of the current art world, at very low strength. They carry no meaning alone.
- **Movement.** Changing week slides by the width of a day column, not the whole page. The time line moves once a minute without animation.
- **Empty.** "An open week." With New event and Import.

## 5. Data, rules and performance

**Payload, optional:** `endDate`, `end` "HH:MM", `tz` (IANA, only if different), `place`, `url`, `who: { [uid]: 'yes'|'maybe'|'no' }`, `every { freq, n, days?, nth?, until?, count? }`, `skip: day[]` (≤ 200), `split: uri` (the series an edited occurrence came from), `alarm` minutes, `uid`, `since: true`, `soon`. `durationMins` is still written when an end exists. `repeatYearly` stays filled for yearly repeats.

**Occurrences** are calculated for the visible range, never stored. A series stops at 750 occurrences per range.

**Import** works in `shared/calendar/` as pure functions: unfold, parse, map, compare. Record id is a hash of `UID` and `RECURRENCE-ID`, so a second import finds the first. 200 writes per run; the rest waits for "Continue". Unsupported rules are listed by title and imported as single events only if chosen.

**Answers** (`who`) need editing rights today. Contributors answer in a comment until a later rule opens that one field. That rule is not part of this plan.

**Budget.** Event: 1 write. Moving: 1 on drop. Agenda with all sources: 0 beyond the mirror, plus up to 2 ledger months for bills. Import of 500 events: 500 writes, over three runs.

**Tests.** Calendar files from three major apps, kept as fixtures. New York, India and a DST change. Leap day. Second Tuesday. Edit "this and following". Import twice. Round trip export and import. Keyboard-only creation and moving. 390 px month.
