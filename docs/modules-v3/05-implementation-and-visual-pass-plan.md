# 05 Implementation and visual passes

How to build what [00](00-master-cohesion-and-architecture.md) to [04](04-shared-life-and-world.md) describe. Part A is for one engineer agent (Claude Code, Opus 5.6, xhigh). Part B is four craft passes, four modules each, on finished behaviour.

Two rules above all:

1. **Truth before features, features before beauty.** Part B does not begin on a module whose tests in Part A are not green.
2. **Nothing here releases to production.** Each phase ends as a reviewed branch. Deploying rules, indexes or hosting is a separate, authorised task ([AGENTS.md](../../AGENTS.md), section 7).

---

# Part A: Build

## A.1 Order and why

| Phase | Content | Why here |
| --- | --- | --- |
| **0** | Fixes F-01 to F-26 | Some of them lose or alter people's records |
| **1** | Contracts C-1 to C-13, rules R-1 to R-4, indexes, chart forms | Everything after builds on them |
| **2** | Habits, Tasks, Goals, Time | Used daily, and Time needs C-8 first |
| **3** | People, Travel, Upkeep, Hearth | First real use of logs, helping hands and safe claims |
| **4** | Writing surface, Notes, Journal, Scripture, Decisions | One shared surface, then four rooms |
| **5** | Money, Body, Library, then Insights | Insights comes last: it reads all the others |
| **6** | Connections across modules, automations, backup version 5, exports | Needs all sixteen |
| **7** | Volume, offline, accessibility, documents | The gate before Part B |

One branch per phase, `feat/modules-v3-<n>-<name>`, from `main`. Small commits that each pass `npm run verify`. Never work on `main` directly, never force-push.

**Two releases, not one.** Everything an old installed app could misread needs the reader first (00, section 6). Phase 0 and step 1.1 form the reader release. New values and record kinds may be written only in a release at least seven days later. Until then they stay behind `featureEnabled` switches.

## A.2 Phase 0: make it true

**0.1 Seed and failing tests**

- [ ] `tests/life.ts`: a second seed, `fullLife()`, with 16 modules and 60 to 400 records each, two members, one circle, two years of ledger months. The small seed stays for images.
- [ ] `tests/e2e/quota.spec.ts`: runs with `fullLife()`, opens all 16 modules, and records reads for first and repeated visits. The limits of 70 and 30 stay. They will fail at first. That is the point.
- [ ] One failing test for each fix. If a test passes at once, the finding was wrong: strike it out in 00 with a note.

**0.2 Lost or altered records** (F-01 to F-11), in this order

| Fix | Files | Done when |
| --- | --- | --- |
| F-03 | `money/transfer.ts`, `backupService.ts` | an archive with memo and tags restores. A broken record is named, and nothing is written before all is checked |
| F-01 | `local.ts`, `Notes.tsx`, `Scripture.tsx`, `Record.tsx` | with 200 notes, a new one opens itself in 100 of 100 runs |
| F-02, F-09, F-10 | `CommandPalette.tsx`, `omnibox.ts`, manifests | the toast names what was stored. A failed commit keeps the text |
| F-07 | `Body.tsx`, then C-9 `patch` in 1.3 | water before the month arrives leaves sleep alone |
| F-04, F-05, F-06 | `Money.tsx`, `useMoney.ts`, `Compose.tsx` | the tests in Money, section 5 |
| F-08 | `items.ts`, `Spaces.tsx` | a record that fails its schema is visible and readable |
| F-11 | rules, in 1.2 | until then, the claim button explains that it is being improved and is off |

**0.3 Wrong lists and numbers** (F-12 to F-26). F-12 and F-13 are solved by C-1 and C-2. All others here.

**Gate 0.** `npm run verify:release` green. Every fix has its test. No change in how anything looks except where a text was untrue.

## A.3 Phase 1: shared contracts

**1.1 Tolerant reader.** Unknown kinds and values show as a plain card. Unknown automation rules are ignored and kept. Archive reader accepts unknown collections and lists them.

**1.2 Rules and indexes.** R-1 to R-4 with all tests from 00, section 5.4. Indexes and exemptions from 00, section 5.2. Run `npm run test:rules`. Check in the emulator that a nested merge keeps the other fields of a mark: the Firestore guide does not state it, and C-9 depends on it.

**1.3 Data layer**

| Contract | Where | Watch out for |
| --- | --- | --- |
| C-1 | `documents.ts`, both adapters, `local.ts` `apply` | the memory adapter must also skip records without the field |
| C-2 | new `core/data/mirror.ts`, `Spaces.tsx`, `localIndex.ts` | shared spaces never on disk. Sign-out deletes the mirror. Nothing before the first frame |
| C-3 | `Record.tsx`, router, `graph.ts` | refused and missing look the same to the outside |
| C-9 | `documents.ts` (`patch`), adapters, `local.ts` `merged` | three implementations, one shared test table |
| C-11 | `merge()` in `documents.ts`, `items.ts` | property tests: order of arrival does not change the result |

**1.4 Contracts between modules.** C-4 `shared/capture/`, C-5 `automations/engine.ts`, C-6 `core/facts/`, C-7 `core/handoff/`, C-8 `core/river/gather.ts`, C-12 `shared/calendar/` and the capture address, C-13 in `types.ts`.

**1.5 Chart forms.** `Gauge`, `Radar`, `Scatter`, `Spans`, `Month`, `Runway`, `Freshness`, and `band`, `target`, `notes` on `Trend`. Each in `/design` with: normal, one value, no value, too few, extreme, very long labels, right-aligned script, both modes. Each with an accessibility test and a table.

**1.6 `habitLogs`** no longer written. The backup still reads old ones.

**Gate 1**

- [ ] `quota.spec.ts` green with `fullLife()`: first dashboard ≤ 70, repeated ≤ 30, second visit of any module ≤ 5
- [ ] `test:speed` green with unchanged limits and `fullLife()`
- [ ] Eager bundle ≤ 160,000 bytes. Target: at most 153,000
- [ ] `check:deps`: still no import between modules
- [ ] A device with the previous release and one with this one edit the same records without loss

## A.4 Phases 2 to 5: the modules

For every module, in this order. A step is one or a few commits.

1. **Schema.** Optional fields from section 5 of its chapter. Reader for old shapes. Fixtures of real old records from every release.
2. **Engine.** Pure functions with unit tests first. No React, no store.
3. **`soon`, `finished`, measures, facts, timeline, matcher, handoffs.**
4. **Daily loop on the phone.** Then the deep-work view on the laptop.
5. **Visualizations** with their sentence and table.
6. **Widgets** in the sizes of 00, section 4.3.
7. **Circle behaviour** with three signed-in people: owner, contributor, viewer.
8. **Export, import, vault page.**
9. **States:** waiting, empty, filtered to nothing, denied, failed, offline.
10. **Tests** listed in section 5 of its chapter.

**Order inside the phases**

| Phase | First | Then | Then | Last | Special care |
| --- | --- | --- | --- | --- | --- |
| 2 | Tasks | Habits | Time | Goals | Goals needs measures from the others |
| 3 | Hearth | Upkeep | People | Travel | Hearth proves R-3 and R-4 first |
| 4 | Writing surface | Notes, Journal | Scripture | Decisions | Decisions uses facts from Journal and Body |
| 5 | Money | Body | Library | Insights | Money only with the ledger tests untouched and green |

**Done means, for each module**

- [ ] The five-second flow takes at most the taps its chapter states, measured in a test at 390 × 844
- [ ] The laptop flow works without a mouse
- [ ] 200 to 400 records: correct lists, counts, widget and search
- [ ] Two devices offline, then online: nothing lost
- [ ] Every flag off: no element, no listener, no file, no trace in palette, widget, River or Insights
- [ ] Works in English with German-length labels and Tamil text
- [ ] Every number is right by hand calculation in at least three cases
- [ ] Reads and writes within the budget in its chapter
- [ ] Old records look right. An old client sees something true
- [ ] No text blames, praises to excess, or promises a reminder

## A.5 Phase 6: across the house

Ten stories, each one end-to-end test. They prove that the rooms form one house without knowing each other.

1. A trip is planned, gets a countdown, packing and a budget. Money is spent with its tag. The trip shows the total. A partner without access to Money does not see it.
2. `spent 12 lunch` moves the budget, the pace, the goal "Save 500" and Insights.
3. The boiler is serviced from its label. The cost goes to Money once. The page of the boiler shows it once.
4. A gift idea becomes a wish, is claimed, and the recipient cannot find out.
5. A question is held, decided, turned into a task, reviewed in 90 days and becomes a principle.
6. A week is planned in Hearth, the list is filled, two people shop, one offline.
7. A call with Mum is noted from the palette, shows in People, in The River and in the goal "Call home weekly".
8. Sleep and mood stand side by side in the Journal and never in a circle.
9. A note is renamed. Three links follow.
10. All sixteen modules are backed up, restored into an empty account and compared record by record. Wallet balances match to the last unit.

Then: Scene templates and automation recipes from 00, section 4.6, on the new events. Turn off every other module and run story 5 again: no dead buttons.

## A.6 Phase 7: gate before Part B

- [ ] `npm run verify:release` complete, results written down as observed
- [ ] A simulated year with 2, 10 and 50 people in the emulator. Reads, writes and bytes replace the estimates in 00, section 5.3
- [ ] Axe without violations: 16 modules, 3 sizes, 2 modes
- [ ] Keyboard-only and screen-reader walk through each daily loop
- [ ] Installed on a real iPhone and a real Android phone, by a person. An agent cannot tick this
- [ ] docs/03, docs/04, docs/11 and AGENTS.md updated to match
- [ ] A backup of the live account taken by the owner **before** any release

## A.7 When to stop and ask

- A rules change beyond R-1 to R-4 seems necessary
- A migration would rewrite or remove existing records, or touch the ledger
- A limit in the quota, speed or bundle test cannot be met
- An old client would lose something
- The specification contradicts AGENTS.md or itself

## A.8 Text to start the build

> Read `AGENTS.md`, `docs/modules-v3/00` and `05`, then the chapter for the current phase. Work on phase N only, on its own branch. Begin with the failing tests. Follow A.4 for each module and stop at the gate. Record what was measured, what was not, and what differs from the specification. Do not deploy. Ask in the cases of A.7.

---

# Part B: Four visual mastery passes

## B.1 What a pass is

Behaviour is finished. A pass changes composition, type, spacing, drawing, motion and words. It adds no field, no query and no rule. If a design needs one, it goes back to Part A.

| Pass | Modules | Theme |
| --- | --- | --- |
| **1** | Habits, Tasks, Goals, Time | rhythm and momentum |
| **2** | Notes, Journal, Scripture, Decisions | paper and silence |
| **3** | Money, Insights, Body, Library | precision and evidence |
| **4** | People, Travel, Upkeep, Hearth | warmth and things |

**Method for each module**

1. Look at the real screen with `fullLife()`: 390 × 844, 820 × 1180, 1440 × 900, light and dark. Write down the three weakest points first.
2. Read its identity in the chapter and its row in 00, section 7.2.
3. Compose on the phone, then the laptop, then the tablet.
4. Draw the signature element until it carries the page alone.
5. States, then motion, then words.
6. Compare with the other fifteen side by side. Related, but not alike.
7. Look at every changed image before accepting it. Never raise a threshold.

**For every module in every pass**

- [ ] **Blind test:** title and icons covered, the room is still recognisable
- [ ] **One lead** per screen. The eye has one place to start
- [ ] **No template:** no row of equal cards, no chart without a question
- [ ] **Spacing** only from the scale. Optical alignment of numerals, marks and icons checked at 200%
- [ ] **Thumb:** daily action in the lower half of the phone, 2.75rem or more, also for left-handed layout
- [ ] **Light:** River valley and Open coast, each in Morning, Golden, Evening and Night, light and dark. Text always on stable ink
- [ ] **Calm versions:** reduced motion, Lighter glass, Low-Battery Mode, 200% text size, forced colours
- [ ] **Extremes:** 0, 1, 7, 400 records. The longest German word. Tamil. An amount of nine digits
- [ ] **Motion:** only transform and opacity, only token times, each movement explains something
- [ ] `check:design` green, no new token without a reason in the pass notes

## B.2 Pass 1: rhythm and momentum

**Habits: the ritual tray**

- [ ] Composition: the lead ring holds 40% of the phone's width. Rings of the list share one vertical axis
- [ ] Story: full, part, resting, not scheduled and not yet differ in shape at 16 px, in grey as well
- [ ] Micro: the ring closes in one stroke, the next habit moves up, Undo is reachable without moving the hand
- [ ] States: everything resting looks peaceful, not empty. First habit in three taps
- [ ] Light: the group of the present time of day is subtly nearer
- [ ] Phone and laptop: matrix with 7 days legible at 390 px. Year view fills the width without scrolling at 1440 px

**Tasks: the day sheet**

- [ ] Composition: text begins on one line down the page. The margin carries priority, circle and nothing else
- [ ] Story: the capacity edge is understood without its label
- [ ] Micro: strike, pause, fold. Dragging shows the exact landing line
- [ ] States: carried over is folded with a count and without weight. An empty day invites planning
- [ ] Light: the sheet is paper in both modes, not a grey list
- [ ] Phone and laptop: field above the keyboard with chips in one line. Plan today works with keys alone and shows them

**Goals: the hillside path**

- [ ] Composition: the path spans the page. Title at its beginning, target at its end
- [ ] Story: past is drawn, future is only suggested. The forecast is visibly a range
- [ ] Micro: a contribution extends the line by its own length. Stones settle once
- [ ] States: resting goals lie flat and dignified. With one point there is no line, but a beginning
- [ ] Light: the hill print stays behind the header and never under the path
- [ ] Phone and laptop: one goal per screen by swipe. Review mode without distraction

**Time: the almanac**

- [ ] Composition: hour lines at the edge of visibility. All-day row clearly separate
- [ ] Story: own events, blocks and other rooms are told apart by form, not only tone
- [ ] Micro: creating by drag snaps to 15 minutes and shows the time beside the pointer
- [ ] States: an open week looks like freedom. Import preview is a calm table
- [ ] Light: bands for parts of the day exist in all four art times and never disturb contrast
- [ ] Phone and laptop: agenda first at 390 px. Week without horizontal scrolling at 1440 px. Three overlapping events still legible

## B.3 Pass 2: paper and silence

**Notes: good paper**

- [ ] Composition: 64ch, generous margins, line height from the reading scale. Tables and code may leave the measure
- [ ] Story: headings, lists, quotes and highlights form a typographic family
- [ ] Micro: tools appear on selection and leave without a jump. The cursor never moves by itself
- [ ] States: saving is one quiet word. A conflict looks solvable
- [ ] Light: writing at night without glare. Links are recognisable by line and tone
- [ ] Phone and laptop: header and dock leave while typing and return by a named button. Three columns breathe at 1440 px

**Journal: the evening page**

- [ ] Composition: more empty space than any other room. The date is the only large type
- [ ] Story: a day of moments reads like a line of music. Tense and low days are drawn with the same care as bright ones
- [ ] Micro: a mood settles like ink. Nothing asks for more
- [ ] States: a blank day has no reproach. The cover is beautiful enough to stay
- [ ] Light: this room carries the hour best. Night is the reference picture
- [ ] Phone and laptop: mood row in thumb reach. Year map legible at 390 px and usable by keys

**Scripture: the study desk**

- [ ] Composition: text column and margin. Notes stand level with their verse
- [ ] Story: the initial is the only ornament. The shelf shows breadth of reading, not merit
- [ ] Micro: the frame draws once a day. Practice reveals word by word without a shift in layout
- [ ] States: an unread shelf is an invitation. A plan at rest keeps its bookmark
- [ ] Light: gold only from `--sun`, sparse, checked for contrast in dark mode
- [ ] Phone and laptop: portion and Done without scrolling. Shelf as a list on phones. Greek, Hebrew and Tamil lines are not cut

**Decisions: the executive journal**

- [ ] Composition: two facing pages of equal weight, a clear fold
- [ ] Story: then and now can be compared line by line
- [ ] Micro: committing is the one solemn moment. It takes less than half a second
- [ ] States: an empty right page means "still to come". Too few reviews: the chart shows its axes and how many are missing
- [ ] Light: dark ink stays dark and warm, not black on white
- [ ] Phone and laptop: a question is captured in one line. Facing pages from 820 px landscape

## B.4 Pass 3: precision and evidence

**Money: the private statement**

- [ ] Composition: decimal marks align through the whole page. One lead figure
- [ ] Story: the runway shows its lowest point at once. A shortfall is clear without alarm
- [ ] Micro: the number pad answers in the same frame. Figures change without rolling
- [ ] States: hidden amounts keep the layout. "Adding up the full history" is patient and honest
- [ ] Light: hairlines hold on 1× and 3× screens in both modes
- [ ] Phone and laptop: expense in two taps and an amount. Statement is print-worthy and prints on one page

**Insights: the observatory**

- [ ] Composition: one finding, much white. No wall of tiles
- [ ] Story: the sentence is right without the chart, the chart without the sentence
- [ ] Micro: one cursor for both lines. Values stand beside it, not over it
- [ ] States: "nothing new" is a finished page. "Not enough days yet" shows the count
- [ ] Light: the second line stays distinct in dark mode and in grey, by dash as well
- [ ] Phone and laptop: a finding per screen. The week matrix is readable at 1440 px without hovering

**Body: the instrument**

- [ ] Composition: nights in full width with hairlines. Three calm rows below
- [ ] Story: usual against today is seen before any number is read
- [ ] Micro: water rises by one step. Wheels for bed and wake feel exact with a thumb and with arrow keys
- [ ] States: not noted is empty, not zero. Sections turned off leave no trace
- [ ] Light: legible at 6 in the morning in a dark room
- [ ] Phone and laptop: morning entry without scrolling. The page for the doctor prints in black and white

**Library: the reading room**

- [ ] Composition: spines on a baseline with honest thickness. Titles legible along the spine
- [ ] Story: a year is recognised by its shelf
- [ ] Micro: a finished book slides into its place, once
- [ ] States: an empty shelf is wood, not a grey box. Put aside looks as good as finished
- [ ] Light: lamp warmth in the evening with AA contrast on every spine
- [ ] Phone and laptop: page number in two taps. 60 spines at 1440 px stay fluid

## B.5 Pass 4: warmth and things

**People: the address book**

- [ ] Composition: the name leads. Marks below in one steady row
- [ ] Story: a year of contact reads as a rhythm, close and distant people with equal dignity
- [ ] Micro: a mark is stamped. The letter bar follows the thumb
- [ ] States: "not yet" is friendly. Remembrance days are quiet in form and words
- [ ] Light: warm tints stay apart from the scope colours
- [ ] Phone and laptop: call and note without going back. Folio with a steady list at 1440 px

**Travel: the dossier**

- [ ] Composition: ticket and spine. The code is the largest thing on a ticket on the day
- [ ] Story: before, during and after look different at first glance
- [ ] Micro: a used stub withdraws. Copying confirms on the spot
- [ ] States: without a connection everything of today is there, and the page says so
- [ ] Light: legible in bright sun at full contrast, and on a night train
- [ ] Phone and laptop: **Now** with one hand and a suitcase in the other. Planning in three columns without crowding

**Upkeep: the house manual**

- [ ] Composition: the plan is balanced with 3 and with 14 rooms
- [ ] Story: just due and long due differ clearly, without red
- [ ] Micro: the bar refills once. Undo stays long enough for wet hands
- [ ] States: "everything is cared for" is a page worth seeing
- [ ] Light: hatching holds in dark mode and in print
- [ ] Phone and laptop: a label leads to Done in one tap. The sheet of labels fits common paper sizes

**Hearth: the kitchen table**

- [ ] Composition: seven places with today laid. The list as a sheet of paper
- [ ] Story: what is for dinner is answered in a second
- [ ] Micro: a hand-drawn line crosses out, then the row waits before it folds
- [ ] States: an empty fridge has charm. A secret claim shows each of the three people exactly what they may know
- [ ] Light: the warmest stock, still clearly different from Journal and Travel
- [ ] Phone and laptop: shop mode with 4rem rows and one thumb. Cook mode readable at one metre on a tablet

## B.6 End of a pass

- [ ] Before and after for each module at three sizes and in both modes, looked at by a person
- [ ] Image comparisons reviewed one by one, then updated. The number changed is written down
- [ ] Axe, `check:design`, `test:speed`, bundle: green, limits unchanged
- [ ] The four modules of the pass laid beside each other, and beside those of earlier passes
- [ ] Notes: what was changed, what was left, what the next pass should know

**Text to start a pass**

> Read `AGENTS.md` section 7, `docs/modules-v3/00` section 7, the chapter for these four modules and B.1 in `05`. Do pass N only. Look at the real screens first and write down the three weakest points of each. Change composition, type, drawing, motion and words, not data or rules. Work through the checklists and show every changed image. Do not deploy.

---

## Not in this plan

Push notifications, photo or file storage, live links to other calendars or banks, map tiles, health device connections, online book search, and any AI call that is not the person's own key. Each needs a paid plan, a server, or data leaving the device. They stay out until the owner decides otherwise.
