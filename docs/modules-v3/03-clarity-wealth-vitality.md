# 03 Clarity, wealth and vitality: Money, Insights, Body, Library

Four rooms that show how things stand. Shared contracts (C-n), fixes (F-n) and rules (R-n) are defined in [00](00-master-cohesion-and-architecture.md). In the audits, *checked* means **Run**, **Read** or **Audit** as explained there.

**How the four fit together.** Money, Body and Library each keep an exact record of one part of life. Insights holds none of its own and asks the others. Money, Body and Insights are always *Mine only* in a person's own space. Library is the sociable one.

---

# Money

## 1. Current code audit

**Works, keep.** Entry, month and balance commit together or not at all, and the rules enforce it. Undo has a fixed id, so it can happen only once. Exchange rates are integers and frozen at entry. Splits always add up. "Check the books" recomputes everything.

**Wrong**

| What | Checked |
| --- | --- |
| A memo or tag on any entry breaks the whole backup restore (F-03) | Read |
| Splits look at 12 months and can show a debt the wrong way round (F-04) | Read |
| A loan entered as a positive balance grows when repaid (F-05) | Read |
| A correction made on two devices counts twice. A corrected old entry takes today's rate (F-06) | Read, Audit |
| `spent 12 for lunch` uses the currency "FOR". `15 minutes stretching` is offered as €15 (F-24) | Audit (Run) |
| The palette posts to an arbitrary wallet and does not name it | Audit |
| "After bills" never goes below zero, so a shortfall is hidden. A weekly bill counts once in 30 days | Audit |
| "Mark paid" tapped by two people posts twice, and the debt flips | Audit |
| Undoing a bill payment leaves the bill moved on | Audit |
| Archiving a wallet with money in it lowers net worth without a word | Audit |
| Entries without a rate are left out of "Spent" silently | Audit |
| In a circle without a shared wallet each person sees totals in their own currency | Audit |

**Thin.** Wallets, budgets and bills cannot be edited. Search skips memo, tag and amount. No net worth over time. "90-day runway" shows 30 days. Fixed categories. No recurring income. No import from a bank.

## 2. Real-world features and journeys

**Phone, five seconds.** New expense opens with the number pad. Amount, Save. Wallet and category come from the last entry with a similar title or the same hour and weekday, and are shown as two chips to change. `spent 12 lunch` in the palette does the same and names wallet and category before Enter.

**Laptop, month end.** The month as a statement: opening balance, money in, fixed costs, everyday, occasional, saved, closing balance. Each line opens its entries. Then budgets against the last six months, bills ahead, and net worth. Twenty minutes, once a month.

**Capabilities**

- **Entries.** Expense, income, transfer, refund, balance check. A refund lowers the spending of its category. Search by title, memo, tag, category, person, amount (`>50`, `12.50`) and across all years.
- **Corrections** keep the original rate, day and statement amount unless one of them is what is being corrected.
- **Wallets** can be renamed, ordered and closed. Closing one with money in it asks where the money goes. Loans ask "How much do you owe?" and show what is left to pay.
- **Categories** of your own, in three groups: Fixed, Everyday, Occasional. Icons from the module set. Merging two moves nothing in the ledger; it is a setting that reads both as one.
- **Budgets** per category, group or tag, monthly or yearly, with optional carry-over and a history of the last six periods. Editable.
- **Bills and income.** Weekly to yearly, amount fixed or "about", pause, notice day for contracts, price history from past payments. "Subscriptions cost €612 a year."
- **Left until payday:** liquid money minus bills before the next income, minus an amount you want to keep. Shown per day as well. Negative is shown as it is: "€40 short before the 28th".
- **90-day runway** with the lowest point named.
- **Months of cover:** how long liquid money lasts at a typical month.
- **Trips and projects** through tags, with a total and a budget. Travel and Upkeep see the total through C-6.
- **Bank import** from CSV: choose columns, check dates and signs in a preview, mark what is already there, then post.
- **Several currencies**, with the entry in the currency paid and the wallet's own beside it.

**In a circle.** Shared ledger with splits by equal parts, shares, percent or amounts. The balance between people always covers the full history. **Settle up** proposes few payments. Tapped twice, it posts once. Afterwards: "Add this to my own ledger", as a handoff into the person's own space, where only they see it. The home currency of a circle is set once by its owner.

**Sub-features:** `runway`, `envelopes`, `budgets`, `bills` as today, and each now also governs its widgets and totals. New: `import` (on), `cover` (on).

## 3. Visualizations

| Chart | Data and drawing | Interaction and words |
| --- | --- | --- |
| **Runway** (`Runway`) | 90 days ahead. A stepped line of known bills and income. Around it the range of everyday spending. A floor line at the amount to keep | "Lowest on 27 February: about €310, between €220 and €400." Each step names its bill |
| **Net worth** (`Trend`, two series and a band) | month ends. Assets above, debts below, the difference as the main line | a month without a rate is an open dot with the reason |
| **Month statement** (`Ledger`) | the lines above, with a small bar in each row for its share of income | rows open their entries |
| **Spending pace** (`Trend` with `band`) | running total this month against the range of the last six | "€612 by the 18th. Usually €540 to €680" |
| **Categories** (`Bars`) | top 8 and the rest, this month and the usual month as a tick | |
| **Budget history** (`Columns` with `target`) | six periods and the limit | |
| **Months of cover** (`Gauge`) | up to 12 months, with your own mark | "4.2 months at a typical month" |
| **Who owes whom** | names and one arrow per payment with the amount. Not a web | same as a list |

Losses and debts are drawn with a pattern and a minus sign. Red stays reserved for errors.

## 4. Identity and spatial rhythm

A statement from a private bank: ruled, exact, silent.

- **Signature.** Figures aligned at the decimal mark, hairlines between rows, a double rule under a total.
- **Phone.** "Left until payday" as the one large figure. Below, the last five entries and what is next. New expense at the thumb.
- **Tablet.** Statement and entries side by side.
- **Laptop.** The month as a full page with a narrow column for budgets and bills. Rows 2.5rem, dense on purpose.
- **Type.** Fraunces for the one lead figure. DM Sans `tabular-nums` for everything else. Currency smaller, before or after the figure as the language requires.
- **Colour.** Almost none. `--water` for the main line, `--sun` for today.
- **Movement.** Figures change in place without rolling. The runway draws once.
- **Private at a glance.** "Hide amounts" replaces every figure with dots, also in widgets, until tapped again.
- **Empty.** "Where is your money today?" First wallet, with its balance.

## 5. Data, rules and performance

**Ledger entry.** No new fields, so no change to its rules. A refund is an `expense` with a positive amount, which the rules accept and `spent` already subtracts. `nets()` uses `Math.abs` and must learn the sign for refunds of split costs.

**Fixed ids** (all already allowed, none begin with `r_`):

- Correction: `c_{oldId}`. A second device's correction is refused, because the id exists.
- Settlement: `s_{hash of currency, from, to, amount, id of the newest entry covered}`.
- Import: `i_{hash of wallet, day, amount, text, position among equals}`. Importing the same file again adds nothing.

**Splits.** Months older than the 12 live ones are read once per device (one read per month) and kept with their `syncedAt`. "Settle up" is offered only when all months are there. Until then: "Adding up the full history…".

**Liabilities.** New ones are stored negative. For an existing positive one the page asks: "Do you owe €5,000 here, or do you have it?" The answer posts one adjustment entry. Never automatically.

**Items, optional:** wallet `rank`, `closedOn`, `keep` (amount to keep); budget `tag`, `group`, `per: 'Month'|'Year'`, `carry`; bill `flow: 'out'|'in'`, `about: true`, `notice` (days), `pausedUntil`, `soon`. An old client would treat income as a bill, so the reader ships first (00, section 6).

**Undoing a bill payment** moves the bill back when its next date is still the one that payment set.

**Net worth** in `users/{u}/netWorthRollups/{YYYY}`, first used here: mark `{YYYY-MM}` → `{ home, assets, debts, fxDate, wallets: { id: minorUnits } }`. Written once, on the first opening after a month ends: current balances minus everything posted since. Backfill: wallets in the home currency exactly; others only where a stored rate for that month exists, otherwise the month is marked incomplete. Circles calculate it live, because the bucket is personal.

**Runway.** Liquid = Bank and Cash. Known = every bill and income date within 90 days. Everyday = weekly totals without bills over 13 weeks; middle value for the line, quartiles for the range. Below 6 weeks of entries only the known steps are drawn, and the page says so. All integers; division by the shared largest-remainder helper.

**Categories** live in the module's settings `categories: { id, name, icon, group, reads?: string[] }[]`. Entries keep their text.

**Bank import.** 3 writes and about 4 rule reads per entry. Limit: 200 entries a run and 500 a day per person (1,500 writes). Date order is detected and confirmed. No file leaves the device.

**Budget.** Entry 3 writes, undo 4, correction 7. Page: 12 months, 1 balance, up to 1 rate, 1 listener = about 15 reads after a longer break, 1–3 when returning. Net worth: 1 read a year shown.

**Tests.** Restore with memo and tags. The 30 December case from F-04. A loan from opening to paid off. Two devices correcting. Two people settling. Weekly bills in 90 days. JPY and KWD (0 and 3 decimals). Import of a file twice, with two equal rows. Hidden amounts in every widget. 30 palette phrases.

---

# Insights

Module id `analytics`.

## 1. Current code audit

**Works, keep.** Careful statistics: rank correlation, at least 14 paired days, correction for many comparisons and for days that resemble each other, a stated range, plain wording. Unknown is not treated as zero for averages. Measures are never forced onto one scale.

**Wrong**

| What | Checked |
| --- | --- |
| A weekly digest saved while a module failed stays incomplete for good (F-19) | Audit |
| Life-area days count every series, and ignore areas set on single records | Audit |
| Opening it reads every module completely: about 2,000 reads with 2,000 records | Audit |
| It almost never finds anything. With 12 series and 30 days only a link of 0.62 or more can pass | Run |
| Habits kept on most days are dropped from comparisons | Audit |
| Today counts as a full day with zero | Audit |
| Weeks always begin on Monday | Audit |
| "Dual-series overlay" is promised, two separate charts are shown | Audit |

**Thin.** No way from a number to its records. No question of one's own. No goals beside trends. No month or year.

## 2. Real-world features and journeys

**Phone, five seconds.** One sentence, one chart: "You slept 25 minutes longer on days you walked. 41 days." Next finding with a swipe or button. Most days there is nothing new, and the page says "Nothing new since Sunday".

**Laptop, Sunday.** The week on one page: seven days as columns, rooms as rows, small charts in each cell. Click a cell to see its records in the drawer. Add one line of your own. Save.

**Capabilities**

- **Ask a question.** Choose two measures: "Does late caffeine go with shorter sleep?" One question tested alone needs far less evidence than 192 pairs at once:

| Smallest link that can be reported | 30 days | 90 days |
| --- | --- | --- |
| Everything against everything (192 tests) | 0.62 | 0.38 |
| One question, same day and one day either side (3 tests) | 0.44 | 0.26 |

  The question is saved with its start date and looked at again each week. It ends with one of three answers: seen, not seen, not enough days yet.
- **From number to records.** Every figure opens the list behind it.
- **Usual range.** Each measure shows its middle 50% over 12 weeks. A change is mentioned only when a whole week lies outside.
- **More to compare:** water, recovery and factors from Body, feelings from the Journal, single habits, spending groups. Each is switched on by the person.
- **Life areas** against your own intention. You say how much attention each area should get (1 to 5). The picture compares days that touched an area with your usual, never with other people.
- **Digest** can be refreshed until the next one appears, names modules that did not answer, and has a line for your own words.
- **Month and year pages** built from stored digests, so they cost a few reads.
- **Pinned measures** on the page and in the widget, with a goal line where a goal follows them.
- **Patterns by weekday**, with at least 8 of each day.

**In a circle.** Works on what the circle shares. Money appears in the circle's currency. No comparison of persons.

**Sub-features** (none today): `questions` (on), `areas` (on), `digest` (on), `patterns` (on).

## 3. Visualizations

| Chart | Data and drawing | Interaction and words |
| --- | --- | --- |
| **Finding** | the sentence, then two aligned lines over the same dates, each with its own scale | the shared cursor reads both values |
| **Question** (`Scatter`) | one dot per day, a line for the middle, a band for the range | table of days. "Seen in 41 days. Not a cause" |
| **Life balance** (`Radar`) | six areas. Your usual as an outline, this month filled, intention as a mark on each axis | also as a list, which is the default on phones |
| **Week matrix** (small `Spark` and `Heat`) | rooms by days | arrow keys, Enter opens records |
| **Any measure as a year** (`Heat`) | five steps from its own range | |
| **Weekday pattern** (`Columns`) | median per weekday with quartiles | |

## 4. Identity and spatial rhythm

An observatory. Few things, far apart, precisely drawn.

- **Phone.** One finding per screen height. The question field at the bottom.
- **Tablet and laptop.** The sentence takes the left third, the chart the rest. The week matrix uses the full width.
- **Type.** Findings in Fraunces as whole sentences. Numbers inside them are not enlarged.
- **Colour.** One measure `--water`, the second `--series-2`. Grey for "usual".
- **Movement.** The lines draw once, together.
- **Copy.** "Goes with", "on days when", "not a cause". No scores, no grades, no arrows in red or green.
- **Empty.** "After two weeks of notes from any two rooms, the first findings appear." With the count of days so far.

## 5. Data, rules and performance

**Reading.** From the mirror and rollups only. Modules not yet on the device are listed: "Library is still arriving". Insights never starts a full read by itself.

**Digest, optional:** `figures: { id, value, unit, currency? }[]`, `missing: string[]`, `line`, `refreshed`. `final: true` is set only when nothing is missing. Old digests stay as they are and get a Refresh button. **Question** record, a new `kind`: `{ kind: 'question', a, b, from, state, seen: { day, r, low, high, n }[] }`. The reader ships first.

**Areas.** A day touches an area once, however many series say so. The area on the record wins over the module's default. A deleted area moves its days to "Not assigned".

**Today** is left out of sums and comparisons until it is over.

**Mostly-kept habits** are compared by the days they were *not* kept, when there are at least 5.

**Engine.** Runs while idle in pieces of 8 ms. Results are kept with the revision of their sources, so an unchanged week is not calculated twice.

**Budget.** Page: 0 to 5 reads. Digest: 1 write a week, 1 per refresh. Month: 5 reads. Year: 53, once, then kept.

**Tests.** Known synthetic data with a planted link, a planted next-day link and pure noise: found, found, silent in at least 95 of 100 runs. Digest with one failing module. Area count for Body on 30 days = 30. No request leaves the device.

---

# Body

## 1. Current code audit

**Works, keep.** One small document a month, "beside your usual" instead of targets, one-tap water, and a wall enforced by rules: nobody else, ever.

**Wrong**

| What | Checked |
| --- | --- |
| "+1 water" before the month has loaded overwrites today with defaults (F-07) | Read |
| Two devices overwrite each other's day | Read |
| Defaults become facts: one glass of water records "Rest" and "Steady" | Read |
| Emptying a number field saves 0 after 1.5 s | Audit |
| `slept 7,5h`, `slept 7:30`, `ran 5 km` are not understood. `walked 800 m` becomes 800 minutes | Audit (Run) |
| Routines lead nowhere: ticks reach no minutes, no trend, no River. The tick is always for today | Audit |
| Flags do not reach the widget, the palette or Insights | Audit |

**Thin.** No chart at all. Sleep is only a length. One kind of movement a day. No weight or other measurement, no medicine times, no own factors.

## 2. Real-world features and journeys

**Phone, five seconds.** Morning: two wheels show when you usually go to bed and get up. Adjust, save. Daytime: +250 ml. Evening: one tap for how recovered you feel.

**Laptop, once a week.** Fourteen nights as bars across midnight, movement below, weight as a line. Drag nothing, just read. Pick a factor to see the nights with and without it.

**Capabilities**

- **Sleep** from bed to wake, with quality 1–5 and times awake. Only a length works too. Naps separately.
- **Movement**, several a day: kind, minutes, optional distance and effort. Kinds can be added.
- **Water** in your own cup sizes, shown in ml or cups.
- **Measurements** you choose: weight, resting pulse, blood pressure, temperature. Shown with the usual range of the person, never with a verdict.
- **Factors and symptoms** of your own, symptoms with strength 1–3.
- **Care and medicine**: what, when, how many are left. "Taken 8:10" with Undo. If a time passes: "Not noted". Refill day appears in the agenda. No advice on doses, no warnings about combinations. The page says that it is a notebook and not a medical device.
- **Workouts** from routines with exercises, sets, repetitions and weight, last time's values beside the fields, a rest timer. Finishing adds the minutes to the day.
- **Cycle** (off by default): days and strength, length of past cycles. No prediction of fertility.
- **Import** of weight and sleep from CSV. Health apps on phones cannot be read by a web app; an iOS Shortcut can send `slept 7:30` through `/capture#text=…`.
- **For the doctor**: a printed page for a chosen period with only the measures you pick.

**Audience.** Mine only, everywhere. Not in digests of a circle, not in facts, not in notifications.

**Sub-features:** `sleep`, `hydration`, `care` as today, now honoured everywhere. New: `measures` (off), `workouts` (on), `cycle` (off).

## 3. Visualizations

| Chart | Data and drawing | Interaction and words |
| --- | --- | --- |
| **Nights** (`Spans`) | 14 or 30 nights, bed to wake across midnight, the usual window as a pale band | "Usually 23:20 to 6:50. Tuesday began 1 h 10 later" |
| **Tonight and usual** (`Gauge`) | last night in your own middle range of 28 days | no target unless you set one |
| **Movement week** (`Columns`, stacked) | minutes by kind | table with distance |
| **Weight** (`Trend` with `band`) | seven-day average as the line, single days as faint dots | "71.4 kg on average, 0.3 less than a month ago" |
| **With and without** | pairs of small bars for a factor: middle value with and without it, number of days | from 5 days on each side. "9 days with, 21 without. Not a cause" |
| **Care day** (`Spans`) | times planned and noted over 24 hours | list on phones |

## 4. Identity and spatial rhythm

A fine instrument, like a good watch: thin lines, small numerals, one hand.

- **Signature.** The night bar across midnight, and the hairline gauge.
- **Phone.** Last night on top, then water, movement, recovery as three calm rows. Sections that are off leave no gap.
- **Tablet and laptop.** Nights take the full width. Details in a column beside them.
- **Type.** Numerals in DM Sans, medium weight, units small and quiet.
- **Colour.** `--water` for sleep and water, `--series-2` for movement. No red for low values.
- **Movement.** Water fills by one step in `--tap`. The gauge needle settles once.
- **Copy.** "Shorter than your usual", never "poor". Nothing about bodies beyond the number asked for.
- **Empty.** "How did you sleep?" Two wheels.

## 5. Data, rules and performance

**Mark in `bodyRollups/{YYYY-MM}`, all optional from now on:** the present fields, plus `bed`, `up` ("HH:MM"), `quality`, `woke`, `nap` (minutes), `moves: { id, kind, mins, metres?, effort? }[]`, `ml`, `m: { kg100?, pulse?, sys?, dia?, temp10? }` (integers), `sym: { [name]: 1–3 }`, `meds: { [careId]: string[] }`, `lifts: { x: string, sets: [reps, kg10][] }[]`, `flow: 0–3`.

`sleepHours`, `moveMins`, `moveType` and `water` stay filled for old clients.

**Writing.** `patch` marks (C-9): each tap sends its own field. Lists of a day (`moves`) are sent whole and merged by `id` on the device before sending. A field nobody touched is absent. "Rest" and "Steady" appear only when chosen.

**Reading old days.** "Rest" with minutes and "Steady" without any other sign cannot be told from defaults. They are shown as "not noted" when the day holds nothing else, and are not rewritten.

**Size.** A full day is at most about 900 bytes, a month 28 KB.

**Care items, optional:** `times: string[]`, `days`, `left`, `perDay`, `refillAt`, `soon`, and for routines `moves: { id, name, sets, reps, kg10? }[]`. Ticking a routine writes to that day's mark.

**Rules.** Unchanged. `isGrantablePersonal` and `isCircleShareable` keep excluding Body.

**Budget.** Any tap: 1 write. Text and wheels: one write after 1.5 s. Page: 2 months and 1 listener = 3 reads. A year: 12.

**Tests.** Water before the month arrives, in emulator and memory adapter. Two devices, two fields, one day. Sleep from 23:10 to 6:50, over a DST night, and after midnight. Emptied fields. Every flag in widget, palette and Insights. No Body text or number in any circle, event, fact or summary.

---

# Library

## 1. Current code audit

**Works, keep.** One-tap Finish on large cards, units that fit the format, quotes that return to the page, `[[links]]` with backlinks.

**Wrong**

| What | Checked |
| --- | --- |
| With 2 of 60 works in progress the widget is empty about 81% of the time (F-12) | Audit (Run) |
| Every edit counts as reading. Finish dates are always today, so 40 old books fill today's River (F-22) | Audit |
| "Add to this shelf" ignores the shelf | Audit |
| "Book finished" runs on any edit (F-15) | Read |
| Taking a work off Finished keeps its finish date | Audit |
| `book flight to Rome` and `watch the kids tonight` become works | Audit |
| Clearing progress saves 0. The author is not searchable | Audit |
| In a circle one rating and one page number for everyone. Quotes added at once are lost | Audit |

**Thin.** No dates to edit, no re-reads, no reading days, no search or sort, no author pages, no year view, nothing about time left.

## 2. Real-world features and journeys

**Phone, five seconds.** The current book is on top. "Page 212" with + and the number pad. Save. Below: "About 5 h left. At your pace, Thursday week."

**Laptop, an evening with the shelves.** Finished works as spines by year. Search, filter by author, tag, format, rating. Open one: dates, sessions, quotes with pages, links to notes. Plan what is next by dragging the Want list.

**Capabilities**

- **Reading days.** Each update stores from, to and optional minutes. A timer is there for those who want it.
- **Dates** you can edit. "I read this in 2019" needs only the year. Unknown is allowed.
- **Reading again** keeps each time with its own dates and rating.
- **Reaching the end** asks: "Finished?" with rating and one line.
- **Put aside** is a shelf of its own meaning, without a sigh.
- **Quotes** with page and your own remark, editable, one export per work.
- **Want list** in your order, with length, reason and who recommended it (a link to a person).
- **Borrowed** works with a return day that appears in the agenda.
- **Formats** beyond today's five: series, game, talk, paper. For series: season and episode.
- **Find:** title, author, tag, quote. Sort by date, author, length, rating.
- **Import** from a Goodreads or StoryGraph CSV, with preview. Finish dates are kept, so old books stay in their years.
- **Covers** are set in type from title and author. No pictures are fetched.
- **Omnibox**: `read Dune by Frank Herbert 412p`, `dune p120`, `finished Dune`. A work named in the text must match, or the word "read", "book" or "film" must come first and no day may follow.

**In a circle.** Shared shelf. Each person has their own progress, dates and rating. "Reading together" shows places side by side, and hides quotes from pages the other has not reached, until tapped.

**Sub-features:** `quotes`, `moods` as today; `moods` now also hides the form field. New: `sessions` (on), `borrowed` (on).

## 3. Visualizations

| Chart | Data and drawing | Interaction and words |
| --- | --- | --- |
| **Shelf** | finished works of a year as spines. Thickness by length, height by format, colour from the four series by format, title set along the spine | each is a button. On phones the shelf scrolls sideways, and a list is one tap away |
| **Reading pace** (`Columns` with `Trend`) | pages or minutes a day over 90 days, with the average | "24 pages on days you read, 4 days a week" |
| **Time left** (`Meter` with date) | remaining at your usual pace for this format | from 3 reading days |
| **Year** (`Columns`) | works and pages by month, goal line if a goal follows it | |
| **Ratings** (`Bars`) | how you rate, by format | from 10 ratings |

## 4. Identity and spatial rhythm

A private reading room with low lamps.

- **Signature.** Spines set in type.
- **Phone.** One open book, then up to two more, then the shelves as tabs.
- **Tablet.** Shelves above, work below.
- **Laptop.** The shelf spans the page. Opening a work moves the others aside and shows it as a card catalogue entry on the right.
- **Type.** Titles in Fraunces, authors in small DM Sans capitals with spacing. Quotes hang their marks.
- **Colour.** Muted series tints on warm stock. Reading mode at night keeps contrast at AA.
- **Movement.** A finished book slides into its place on the shelf, once.
- **Copy.** "Put aside", never "abandoned".
- **Empty.** "What is on your bedside table?"

## 5. Data, rules and performance

**Payload, optional:** `startedOn`, `finishedYear`, `rank`, `kindOf` ('Series', 'Game', 'Talk', 'Paper'; `mediaType` keeps its nearest old value), `season`, `episode`, `by` (who recommended, Reference), `borrowed: { from, until }`, `link`, `quoteList: { id, text, page?, remark?, day }[]`, `soon`. `quotes: string[]` stays filled with the texts.

**Log** `modules/library/logs/{YYYY}`:

- `{workId}_{uid}_{day}_{n}` → `{ by, from, to, mins? }` for reading days
- `{workId}_{uid}_f{n}` → `{ by, start?, end?, rating?, line? }` for each time finished

In a person's own space `progress`, `rating` and `finishedOn` on the item stay in step. In a circle the log decides, and the item shows the latest.

**`activity`** is raised only by reading days and finishing. Existing activity is kept, and a note in Insights says "Before this update, edits were counted too" for periods that touch it.

**Rules.** R-2.

**Budget.** Progress: 2 writes (item and log). Page: 1 listener and 1 log. Import: 1 write per work, 200 a run, plus 1 write per finished work.

**Tests.** 60 works with 2 in progress. 40 imported books in their own years, none in today's River. Two people with different pages. Series progress. Pace with gaps. Palette phrases, 20 yes and 20 no.
