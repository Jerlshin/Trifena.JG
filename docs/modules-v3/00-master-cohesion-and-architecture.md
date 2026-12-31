# Modules v3: cohesion and architecture

Written on 31 December 2026 against `main` at `7f35906`. Planning only. No application code, dependency or rules file changed with these documents.

| Document | What it holds |
| --- | --- |
| **00 (this one)** | What must be fixed first, the shared contracts, the integration matrix, the Firestore delta, the visual rules |
| [01 Daily momentum](01-daily-momentum.md) | Habits, Tasks, Goals, Time |
| [02 Inner sanctuary](02-inner-sanctuary.md) | Notes, Journal, Scripture, Decisions |
| [03 Clarity, wealth and vitality](03-clarity-wealth-vitality.md) | Money, Insights, Body, Library |
| [04 Shared life and world](04-shared-life-and-world.md) | People, Travel, Upkeep, Hearth |
| [05 Implementation and visual passes](05-implementation-and-visual-pass-plan.md) | Build order, gates, tests, four craft passes |

These documents extend [AGENTS.md](../../AGENTS.md), [docs/03](../03-plugin-architecture-and-feature-catalog.md), [docs/11](../11-local-first-and-performance.md) and the [Personal OS report](../personal-os/RELEASE-REPORT.md). Where they disagree with an older document about a module's features, these win. Where they appear to disagree with AGENTS.md, AGENTS.md wins.

Ids used throughout: **F-nn** is a fix (section 2), **C-n** a shared contract (section 3), **R-n** a rules change (section 5.4).

---

## 1. Where Trifena stands

The base is good. The outbox, the rebase on top of newer copies, the packed rollups, the immutable ledger, the audience walls and the design system are sound and stay. What keeps the modules from replacing dedicated apps is narrower than "missing features", and it repeats:

1. **Lists are cut off at 50 records, in random order.** Every query sorts by document id and ids are random. Past 50 records a module silently shows part of the truth. Dashboard widgets show 4 to 8 arbitrary records, so "No tasks due right now" can be false.
2. **Some captures are lost or land in the wrong record.** Two of these were confirmed directly (F-01, F-02).
3. **Modules record that something happened, but not what.** People knows the last contact, not the contacts. Upkeep knows the last service, not who did it or what it cost. Goals knows the current value, not the path.
4. **Modules barely know about each other.** Links exist only where someone types `[[…]]`. A trip cannot show what it cost. A gift idea cannot become a wish.
5. **Charts are few and mostly generic.** Several modules have none.

The plan follows from that order: make it true, then make it whole, then make it connected, then make it beautiful.

### How far each claim was checked

Four read-only audits covered every module. Claims below carry one of three marks:

- **Run**: the function or expression was executed outside the app, or the arithmetic was calculated.
- **Read**: the responsible lines were read by the author of this document.
- **Audit**: found by an audit that cites the lines. Confirm before fixing.

Nothing was reproduced in a running app, on a device, or against production data. Phase 0 starts by writing a failing test for each fix, which settles any doubt.

---

## 2. Fix before features

No new feature ships in a module while its fixes here are open. The full list of smaller defects sits in each module's audit.

### 2.1 Lost, overwritten or wrong records

| Id | Defect | Where | Checked | Fix |
| --- | --- | --- | --- | --- |
| **F-01** | "New note" and "Keep a verse" can open a **different existing record** and edit it. A new id that sorts after the 50th loaded one is not added to a full page, and the page falls back to its first row. Chance: 18% at 60 records, 50% at 100, 75% at 200. In other modules the new record is missing from the list | `src/core/data/local.ts:97-100`, `Notes.tsx:180`, `Scripture.tsx:270` | Read, Run | C-2 and C-3. Never fall back to `visible[0]` when an id was asked for |
| **F-02** | The palette says "Saved to Scripture" for `Dentist 14:30` or `Gym 18:30` and stores nothing. `Ps 23` and `Song of Songs 8:6` do not match | `scripture/manifest.ts`, `CommandPalette.tsx` | Run, Read | C-4. A commit returns what it stored. The toast repeats that and nothing else |
| **F-03** | One ledger entry with a memo or tag makes the **whole backup restore throw**. The transfer schema is strict and lacks `note` and `tags`. On commit, profile and settings are already written by then | `money/transfer.ts:24-48`, `backupService.ts:334-368` | Read | Add both fields. Parse every module before the first write |
| **F-04** | Splits look at 12 months only. When an expense is older than that and its settlement is not, only the settlement counts, so the debt appears **reversed**, with a "Mark paid" button | `Money.tsx:946-948` | Read | Settle over the full history. No "Mark paid" until it is loaded (Money, 5) |
| **F-05** | A loan entered as a positive balance grows when repaid and lowers net worth twice | `Money.tsx:68` | Read | Liabilities are stored as negative. The form asks "How much do you owe?" (Money, 5) |
| **F-06** | Correcting an entry posts an undo and a replacement separately. Two devices correcting the same entry leave both replacements. The replacement also takes **today's** exchange rate | `useMoney.ts:91-95`, `Compose.tsx:239-242` | Read (two commits), Audit (rate) | Deterministic replacement id. Keep the original `fxSnapshot` unless amount, currency or day changed |
| **F-07** | "+1 water" before the month has loaded writes a whole day of defaults over today's sleep, factors and note. Two devices overwrite each other's day | `Body.tsx:81-95` | Read | C-9 `patch` marks: send only the field that changed |
| **F-08** | `Swim 800m tomorrow` becomes an 800-minute estimate. The schema allows 480, so the task is saved and **hidden everywhere** | `tasks/engine.ts:108`, `tasks/manifest.ts:37`, `Spaces.tsx:118-130` | Run, Read | Validate on save. A record that fails its schema is shown as a plain read-only card with its text, never dropped |
| **F-09** | The word `constructor` in a task crashes the composer, because `in` also finds inherited names | `tasks/engine.ts:112` | Run | `Object.hasOwn`. Every matcher runs inside a guard that returns "no match" on error |
| **F-10** | `mood 4 great call` in the palette replaces the line already written today | `journal/manifest.ts` | Audit | Append as a new moment (Journal, 5) |
| **F-11** | Secret wishes leak. A recipient can set their own reveal date to yesterday, or test whether a wish is claimed by creating a claim with a false recipient | `firestore.rules`, `wishlistClaims` | Read | R-4 |

### 2.2 Wrong lists and wrong numbers

| Id | Defect | Checked | Fix |
| --- | --- | --- | --- |
| **F-12** | Dashboard widgets of Tasks, Time, People, Travel, Upkeep, Library, Decisions and Hearth load a few records by id, then filter | Read | C-1 |
| **F-13** | Opening one module subscribes to the first 50 records of nearly every enabled module: up to about 600 reads | Read | C-2 |
| **F-14** | Adding a person counts as contact today. Adding a chore or an asset counts as work done today | Audit | No activity on creation. "Not yet" is a state |
| **F-15** | `record.completed` fires on every save after the first, so "Book finished" runs when a page number changes | Read | C-5 |
| **F-16** | UTC dates: `notes/manifest.ts:68`, `scripture/manifest.ts:100`, `decisions/insights.ts:24`. `money/rates.ts:68` is deliberate and stays | Read | `getTodayLocalDate(ctx.timezone)`; a lint rule rejects `toISOString().slice(0, 10)` outside `rates.ts` |
| **F-17** | Together Days reads the 50 lowest summary ids, so it goes blank after some weeks | Read | One bounded query per member from their own id range. The existing adapter can do it: `page(path, { actor }, '{uid}_{dayBefore}', 14)` |
| **F-18** | Habits: weekly quota scored per calendar week over part-weeks, January graphs lack December, pausing rewrites the past, low-battery completions stored as partial | Audit (Run) | Habits, 5 |
| **F-19** | A weekly digest saved while a module failed to load is final forever. Life-area days count each series, so 30 days of sleep and movement read "60 days" | Audit | Insights, 5 |
| **F-20** | Goals: editing can silently relink a goal and reset it. Linked goals lose their number when reached. 80 kg toward 72 is "reached" at once | Audit (Run) | Goals, 5 |
| **F-21** | Calendar import keeps 40 events, drops end dates, repeats and time zones, and duplicates on a second import. The toast reports success | Audit (Run) | Time, 5 |
| **F-22** | Library counts every edit as reading. Finish dates are always today | Audit | Library, 5 |
| **F-23** | A trip that ended reads "8 days away", which is its length | Audit | Travel, 5 |
| **F-24** | `€15 "minutes stretching"`: `15 minutes stretching` is offered as an expense, and `spent 12 for lunch` uses the currency "FOR" | Audit (Run) | C-4 with the list of 32 supported currencies |
| **F-25** | The quota test seeds about three records per module, so none of the volume problems show | Read | A realistic seed: 16 modules, 60 to 400 records each |
| **F-26** | The search index stores titles and 240 characters of **circle and shared-profile** records on the device, although the row shelf deliberately never does | Read | Shared rows stay in memory. Existing ones are cleared once |

---

## 3. Shared contracts

Thirteen additions to Core. Modules reach each other only through these. None of them lets a module import another, and `dependency-cruiser` keeps enforcing that.

### C-1 Ordered feeds and "wants attention"

`FeedQuery` today is equality plus a size. Add one optional ordered slice, implemented in the Firestore and memory adapters and in `LocalDocuments.apply`:

```ts
export interface FeedQuery {
  filter: Filter;
  size: number;                       // still at most 50
  order?: { by: 'payload.soon' | 'syncedAt' | 'id'; dir?: 'asc' | 'desc'; from?: string | number; to?: string | number };
}
```

`by` is a closed list, so nobody can ship a query that needs an index that does not exist.

**`payload.soon`** is one derived local date on an item: the next day this record wants to be seen. It is **left out** when there is none, because Firestore skips documents that lack the ordered field, and that is exactly right here. Each module declares a pure function and `items.ts` calls it on every save:

```ts
soon?: (payload: unknown) => LocalDateString | undefined;   // no "today" argument
```

It must not depend on today. That way nothing has to be rewritten at midnight.

| Module | `soon` is |
| --- | --- |
| tasks | `from` if set, else `due`. Absent when done or undated |
| goals | earliest of next open milestone date, next review, due. Absent when reached or resting |
| rhythm | next occurrence date. For repeats, the first one not before the last save |
| notes | unlock day of a sealed capsule |
| scripture | next memory review, or next prayer date |
| decisions | `decideBy` while weighing, else next review |
| library | loan return date, for borrowed works |
| people | earlier of the next hello and the next yearly date minus 7 days |
| travel | start date. During the trip, end date. Absent afterwards |
| home | chore due date, or warranty end minus 60 days |
| hearth | reveal day of a wish. Groceries and recipes have none |
| habits, journal, money, body, analytics | not used. They read rollups or balances |

A record whose date passed (a birthday, a yearly event) keeps an old `soon` until it is next saved. The owner's device refreshes such records when it loads them, at most 20 a day. Until then the widget still shows the right words, because it computes them from the record itself.

`payload.soon` lives inside `payload`, not beside it, so contributors may change it under the current rules.

### C-2 The mirror: every record, one read

A module page should know all its records, not the first 50. For a person's **own** space:

1. **Fill once.** The first time a module opens on a device, its records are paged in 50 at a time and kept in IndexedDB. The open module goes first. Others fill while idle, at most 500 documents per device per day.
2. **Then ask only what changed.** One listener per open module: `syncedAt > cursor`, ascending, at most 50. A module nobody touched costs **one read** instead of 50.
3. **Check once a week.** `count()` costs one read for up to 1,000 records. If it differs from the mirror, that module is filled again. The same happens if the cursor is older than 25 days, because permanently deleted records leave no trace after 30.

`syncedAt` is a server timestamp. It cannot be `updatedAt`, which is written by the device: a change made offline three days ago arrives today with a three-day-old stamp, and another device would never see it. The Firestore adapter adds `syncedAt` on write and hands it to the app as milliseconds. Nothing above the adapter sets it (R-1).

**Shared spaces** are held in memory for the session, never on disk, matching `keeps()` in `local.ts:314`. Opening a module there reads that module only.

What this replaces: `loadMore`, `overflow`, the "Load more" button, and the subscription to every other module. Links, backlinks and search use the mirror. `localIndex` becomes a search structure built from it.

Not everything is loaded at start. The dashboard loads the modules on the active Scene after the first frame. `npm run test:speed` keeps its limits.

### C-3 Open by address

`open(uri)` resolves a record from the mirror, or reads that one document, and only then shows it. If it is gone, the page says so. It never shows a neighbour instead. Asking twice for the same record opens it twice.

- Addresses carry the space: `/p/home/item/{id}?in={circleId}`. QR labels and copied links use the same form. A circle id grants nothing by itself; the rules still decide.
- `useOpenRecord` keeps its name and changes underneath.

### C-4 One capture grammar

`shared/capture/` holds small pure parsers that every module uses, so `tomorrow 5pm` means the same everywhere.

| Reader | Understands |
| --- | --- |
| `day` | today, tonight, tomorrow, yesterday, fri, next fri, in 3 days, 12 May, 2027-03-04 |
| `clock` | 14:00, 5pm, 7.30, at noon |
| `span` | 25m, 1h30, 45 min, 7:30 (only after "slept") |
| `money` | €12, 12 EUR, 12,50 kr, 1.250,00. Only the 32 supported currencies. A bare number is money only after spent, paid, bought or got |
| `repeat` | daily, every monday, every 2 weeks, monthly on the 31st |
| `quantity` | 2x, 500 g, 1 l |
| `tags`, `area`, `person`, `link` | #tag, ~area, @Maya, `[[Title]]` |

Rules:

- **"800m" is a distance and "25m" is a time.** Minutes above 480 stay in the title. Every reader leaves text it does not understand in place.
- Matchers stay in the manifests and only score. Heavy parsing loads with the commit. Budget: at most 3 KB gzip more in the eager bundle, which has about 11 KB left (149,074 of 160,000 bytes).
- A preview shows exactly what will be stored: day, wallet, person, currency. If two modules score within 0.1 of each other, both are offered and the number keys choose.
- A commit returns `{ ok: true, uri, label, undo }` or `{ ok: false, why }`. The toast uses that. On failure the text stays in the box.
- Shared spaces: the matcher receives the scope. Without permission to add, it does not match.
- Fallback for text nothing recognises: Task if it has a date, else Note. Nothing typed is ever dropped.

Section 4.1 has the grammar per module.

### C-5 Events that mean something

`items.ts` stops guessing. A module declares `finished(before, after): boolean`, and `record.completed` fires only when that turns true. Undo and edits emit nothing.

New events: `task.completed`, `habit.logged`, `book.finished`, `chore.done`, `contact.logged`, `bill.paid`, `decision.reviewed`, `goal.milestone`, `prayer.answered`, `meal.cooked`. Omnibox saves emit the same events as forms.

The list of events sits in `UserPreferences`, and an old client rejects values it does not know. So the reader that ignores unknown rules ships one release before the first writer (section 6).

### C-6 Facts: what other rooms know

A module can ask "what do you know about this?" without knowing who answers.

```ts
interface FactQuery { about: { tag: string } | { uri: string } | { day: LocalDateString }; range?: DateRange }
interface Fact {
  id: string; pluginId: string; label: string; formatted: string;
  value?: number; minorUnits?: number; currency?: string;
  day?: LocalDateString; uri?: string;
}
factsProvider?: { facts(ctx: SpaceContext, q: FactQuery): Promise<Fact[]> };
```

Core renders the answers with one component, `<Facts about={…} />`, beside `<Related>`. Examples: a trip shows what was spent with its tag. An appliance shows its repairs and their cost. A decision shows how you slept and felt that day.

- Providers answer from what is already on the device: the mirror, rollups, loaded ledger months. At most one document read per answer.
- **Same space only.** In a circle, only facts from that circle. Journal, Body, Money and Insights in a person's own space never answer in a shared one, even to their owner, so nothing private appears on a screen that might be turned toward someone.
- A module that is off or failed simply does not answer.

### C-7 Handoffs: start there, finish here

```ts
interface Handoff {
  to: string;
  from: Reference;
  draft: { title?: string; body?: string; day?: string; endDay?: string; at?: string; minutes?: number;
           minorUnits?: number; currency?: string; tags?: string[]; links?: Reference[]; url?: string };
}
accepts?: readonly (keyof Handoff['draft'])[];
```

The shell opens the other module's capture sheet with the draft filled in. The person confirms. The new record links back. Nothing is written without that tap.

| From | To | Carries |
| --- | --- | --- |
| Decision | Task, Goal | what was chosen, review day |
| Gift idea (People) | Wish (Hearth), Expense (Money) | title, price, link |
| Appliance (Upkeep) | Expense | price, purchase day |
| Chore | Expense, Time | cost, when the plumber comes |
| Trip | Time (countdown), Packing tasks, Expense | dates, tag |
| Note selection | Task, Decision, Verse | text, link back |
| Task | Time (block) | title, estimate |
| Goal | Habit, Task | title, link |
| Recipe | Groceries | ingredients (same module, same mechanism) |
| Verse | Journal, Note | reference and own words, never a translation text Trifena supplied |
| Digest | Note | as today |

If the target is off, the button is not shown.

### C-8 One set of days

`River.tsx` gathers dated events from every module inline. Lift that into `gatherDays(ctx, range)` and give `TimelineEvent` two optional fields: `at` ("14:00") and `minutes`. Honour `endDate`, which is ignored today.

Three screens then share it: The River, the Agenda in Time, and "What was going on" in Journal and Decisions. Results are kept for the session and refreshed by events, so moving between them costs nothing.

### C-9 Packed logs

Several modules need a history: contacts, services, reading, contributions, meals. One document per event would cost a read each. Instead, one document per year (or month), using the marks pattern Habits already proved:

`{users|circles}/{id}/modules/{plugin}/logs/{YYYY}`

```ts
interface Log<M> extends BaseDocument { marks: Record<string, M & { by: string; gone?: true }>; last: string }
```

- Each commit touches one mark and names it in `last`. Two people adding at once never collide.
- A removed entry becomes `{ by, gone: true }`. Marks are never deleted, so an undo can bring it back.
- **`patch: true`** on a `Change` sends only the changed fields of a mark. The store merges them into the rest. `LocalDocuments.merged()` and the memory adapter must do the same. This also fixes F-07 for `bodyRollups`.
- Keys must not contain `/`, `.`, `` ` ``, `[`, `]`, `*` or `~`.

Used by goals, scripture, decisions, library, people, home and hearth. Habits, Journal and Body keep the rollups they have. `peopleRollups`, `homeRollups` and `customRollups` are allowed by the rules and **never written by any code**; they stay untouched and unused.

Size: 1,000 marks of 200 bytes are 200 KB. At 600 KB the app starts a second document, `{YYYY}b`.

### C-10 Seven new chart forms

The design system has `Trend`, `Columns`, `Bars`, `Spark`, `Heat`, `Ring`, `Meter`, `Stat`, `Ledger`, `Current`, `Dated`. Sixteen modules need seven more, all in `src/design-system/`, each with a `/design` entry:

| Form | Shows | Used by |
| --- | --- | --- |
| `Gauge` | one value inside its usual range, with a marker | Body, Money (months of cover), Tasks (day capacity) |
| `Radar` | six areas against the person's own usual shape | Insights |
| `Scatter` | two measures, with optional diagonal or quadrants | Decisions (calibration), Journal (mood and energy), Insights |
| `Spans` | bars on a time axis, also across midnight | Body (sleep), Travel (stops), Goals (horizons), Time (week) |
| `Month` | a month grid of dated things, with a list on phones | Time, Hearth, Upkeep |
| `Runway` | a stepped line ahead, with a range and a floor | Money, Goals (forecast) |
| `Freshness` | time left, then time past, on one scale | Upkeep, People, Scripture memory |

`Trend` also gains `band` (usual range), `target` (a line) and `notes` (dated marks).

Every form ships with: a text sentence that states the finding, a "Show as table" switch, pointer, touch and arrow-key scrubbing with the value in words, shape or pattern beside colour, `--series-1..4` at most, an honest state for too little data, and a still version for reduced motion.

### C-11 Lists that merge, and undo everywhere

**Keyed lists.** `merge()` in `documents.ts` replaces arrays whole, so two people ticking different packing items lose one tick. Extend it: when all three versions are arrays of objects with an `id`, merge by `id`. Order follows the person who moved something; additions are kept; an item one side deleted and the other left alone goes. New list entries always get an `id`. Entries without ids keep today's behaviour and gain one on the next edit.

**Undo.** Every one-tap change shows a notice with Undo for 6 seconds. Undo restores the previous payload fields through `rebase`, so it also takes back the activity count. `⌘Z` does the same for the last change while the notice is visible.

### C-12 Reminders without a server

Trifena cannot send push notifications on Spark: that needs a server that wakes up. The honest options, in order:

1. **Calendar export with alarms.** Any dated record can go into an `.ics` file with a `VALARM`. The phone's own calendar then rings. Exporting again updates the same event, because `UID` stays the same.
2. **The first open of the day** shows what wants attention, through `soon`.
3. **`/capture#text=…`** opens the palette with text filled in. Works from iOS Shortcuts, NFC tags and home-screen shortcuts. Text arrives in the fragment, is never sent to a server, and always needs a confirming tap. The web manifest gains `shortcuts` for Task, Expense, Check in and Grocery, and `share_target` with a GET action where the platform supports it.

No badge counts, no streak alarms. Screens never promise "we will remind you".

### C-13 Measures

Series and goal metrics gain three optional fields: `better: 'more' | 'less' | 'steady'`, `scale: 0 | 1 | 2` (decimals held as integers) and `usual` (the person's own median over 12 weeks). They let Goals handle "80 kg to 72", let Insights phrase a change without judging it, and let charts draw the usual band.

---

## 4. Integration matrix

### 4.1 Omnibox grammar

| Module | Understands | Stores | Never matches |
| --- | --- | --- | --- |
| Habits | `done meditate`, `water 3`, `log reading 20` | a check-in today, only if the name matches one active habit | names that match nothing |
| Tasks | anything with a date or `task …`; `call bank fri 10:00 #admin !high 15m every month` | task | — |
| Goals | `goal: read 24 books by 31 Dec`, `goal savings +200` | goal, or a contribution to one | bare numbers |
| Time | `event dentist fri 14:00 45m`, `countdown Kyoto 12 May`, `lunch with Sam tomorrow 12:30` | event with a real time | a time without a day word or noun |
| Notes | `note …`, `[[Title]] …` appends | note, or an addition to one | — |
| Journal | `mood 4 energy 3 long walk`, `grateful for …` | a moment on today's page | `mood board ideas` |
| Scripture | `John 3:16 …`, `Ps 23`, `1 Cor 13:4-7`, `pray for Anna` | verse, prayer | `Dentist 14:30`, any word that is not a book name or known short form |
| Decisions | `decide: new laptop by friday`, `principle: …` | an open question, or a principle | — |
| Money | `spent 12 lunch`, `€4.50 coffee yesterday`, `got 200 refund`, `moved 100 to savings` | posted entry, naming the wallet in the preview | `15 minutes stretching` |
| Insights | `insights sleep and mood` | opens that comparison. Stores nothing | — |
| Body | `slept 7:30`, `slept 23:10-6:40`, `ran 5 km 28 min`, `walked 40m`, `weight 71.4` | that field of today's record | `walked 800 m` as minutes |
| Library | `read Dune by Frank Herbert`, `finished Dune`, `dune p120` | work, finish, or progress | `book flight to Rome`, `watch the kids` |
| People | `called Mom`, `met Sam yesterday`, `gift for Maya: vinyl` | contact or gift idea on the **matching person**; offers to add someone unknown | creating "Maya: vinyl" |
| Travel | `trip Lisbon 12-18 May`, `pack sunscreen` | trip, or a packing item on the current trip | — |
| Upkeep | `descaled kettle`, `chore clean oven every 90 days`, `asset boiler` | completion, chore or asset | `home insurance renewal` as a chore |
| Hearth | `buy milk, eggs, 2 bread`, `dinner fri: lasagne` | several grocery rows; a meal on a date | `buy tickets tomorrow` (task, because of the date) |

### 4.2 Dial and room verbs

The verb nearest the thumb is the one done daily. Every verb also exists as a visible control. Existing tab verbs stay behind these.

| Module | First three verbs | From elsewhere through the dial's capture ring |
| --- | --- | --- |
| Habits | Log next habit, Rest day, New habit | Log next habit |
| Tasks | New task, Plan today, Start focus | New task |
| Goals | Add progress, New goal, Review | — |
| Time | New event, Today, Week | New event |
| Notes | New note, Find, Today's note | New note |
| Journal | Add a moment, Write, Year | Add a moment |
| Scripture | Continue reading, Review verses, Keep a verse | Keep a verse |
| Decisions | New question, Reviews due, Principles | New question |
| Money | New expense, Pay a bill, Settle up (circles) | New expense |
| Insights | Ask a question, This week, Compare | — |
| Body | Add water, Log sleep, Log movement | Add water |
| Library | Update progress, Add work, Keep a quote | Update progress |
| People | Log contact, Add person, Coming dates | Log contact |
| Travel | Today on this trip, Pack, New trip | Pack (only during planning) |
| Upkeep | Mark done, Add chore, Add asset | Mark done |
| Hearth | Add groceries, Shop, Plan a meal | Add groceries |

### 4.3 Dashboard widgets

`Widget()` receives `size` and `config` today and mostly ignores both. In v3 each size answers a different question. Every widget names its audience, works from the keyboard, and has an empty state with one action.

| Module | 1×1 | 2×1 | 2×2 | 4×1 and 4×2 |
| --- | --- | --- | --- | --- |
| Habits | ring and next habit | next three | today by time of day | 14 days across |
| Tasks | count left today | next two | today and overdue, tickable | week by day |
| Goals | nearest goal | nearest, with path | three goals | horizon line |
| Time | next event | next two | agenda, 3 days | week strip |
| Notes | — | pinned note | pinned and recent | — |
| Journal | mood tap | mood and energy | check-in and line | month of days |
| Scripture | reading portion | portion and progress | kept verse, own text | — |
| Decisions | reviews due | next review | open questions and reviews | — |
| Money | left until payday | spent and pace | cashflow, wallets | 90-day runway |
| Insights | — | one finding | last seven days | digest |
| Body | water | last night | sleep, movement, water | week of sleep |
| Library | — | current work, +pages | up to three in progress | year shelf |
| People | — | next hello | three hellos and dates | year of birthdays |
| Travel | days to go | next booking | trip card | days of the trip |
| Upkeep | rooms needing care | next chore | three chores | rooms |
| Hearth | items to buy | groceries, tickable | tonight and groceries | week of meals |

### 4.4 The River, Goals and Insights

New or changed parts are in **bold**.

| Module | In The River | Goal measures | Insights series |
| --- | --- | --- | --- |
| Habits | days kept | all, one habit, **minutes or amount of one habit**, **circle habits** | `habits.done`, **one series per habit, opt-in** |
| Tasks | due day; **done day** | done, by tag, **by project** | `tasks.done`, **`tasks.focus` minutes** |
| Goals | due; **milestones; reviews** | none, to avoid loops | `goals.steps` |
| Time | events, countdowns, **with times and end days** | **hours in blocks by tag** | `rhythm.events` |
| Notes | written days; **capsule openings** | notes written | `notes.written` |
| Journal | a page exists, never its text | days written | `journal.mood`, `journal.energy`, **`journal.moments`** |
| Scripture | reading, answered prayers | all readings, one plan, **chapters read** | `scripture.time` |
| Decisions | decided, **decide-by**, reviews | **reviews done** | `decisions.logged` |
| Money | spending per day; **bills and income ahead** | wallet balance, **saved this period**, **debt remaining** | `money.spent` |
| Insights | — | — | reads all |
| Body | days with a record | minutes, active days, **nights in your usual range**, **weight** | `body.sleep`, `body.movement`, **`body.water`, `body.recovery`, factors** |
| Library | finished; **started; loans due** | works, books, **pages, hours** | `library.sessions` counted from **real reading days** |
| People | **every contact; birthdays and dates** | **contacts, people reached** | `people.checkins` |
| Travel | whole trip as a span; **bookings** | **nights away** | not correlatable |
| Upkeep | done, due, warranty ends | **chores done** | `home.completed` |
| Hearth | **meals cooked**, reveals | **meals cooked at home** | `hearth.activity` |

A goal can follow any measure above without Goals knowing the module. In circles, measures come from the circle's records only.

### 4.5 Audience and permissions

Nothing here widens access. "Mine only" is enforced by rules today and stays.

| Module | Circles | A person can open theirs to a partner | Totals-only view | New shared behaviour |
| --- | --- | --- | --- | --- |
| Habits | yes | yes | yes | rest days are neutral for Together Days |
| Tasks | yes | yes | yes | an assignee can finish their task (R-3) |
| Goals | yes | yes | yes | contributions per person (C-9) |
| Time | yes | yes | yes, now with a page | who is coming |
| Notes | yes | yes | yes | side-by-side conflict copies |
| Journal | shared questions only | **never** | no | unchanged |
| Scripture | yes | yes | no | each person's own plan progress and memory |
| Decisions | yes | **never** | no | one view per person before deciding |
| Money | yes | **never** | no | full-history splits |
| Insights | derived | **never** | no | unchanged |
| Body | **never** | **never** | no | unchanged |
| Library | yes | yes | yes | own rating and progress per person |
| People | yes | yes | yes | who called last. Gift ideas default to Mine |
| Travel | yes | yes | yes | packing by person |
| Upkeep | yes | yes | yes | whose turn; helpers can mark done (R-3) |
| Hearth | yes | yes | no | helpers can tick (R-3); safe claims (R-4) |

### 4.6 Life Areas, Scenes and local automations

**Life Areas.** Each module keeps its default (Habits and Body: health; Journal and Scripture: faith; Money: finances; People and Travel: us; Upkeep and Hearth: home; the rest: growth). The area set on a single record always wins, and forms offer it where a module spans several: Tasks, Goals, Time, Notes, Library, Decisions, Habits. If the default area was deleted, days go to "Not assigned" instead of vanishing.

**Scenes.** A Scene chooses widgets, never permissions. The six templates gain widgets that now tell the truth:

| Scene | Widgets it suggests |
| --- | --- |
| morning | Body last night, Scripture portion, Habits next three, Time next event |
| focus | Tasks today, Goals nearest, Notes pinned |
| travel | Travel now, Time agenda, Money spent and pace, Hearth hidden |
| evening | Journal check-in, Habits evening, Hearth tonight |
| sunday | Insights digest, Money left until payday, People next hello, Hearth week |
| couple | Hearth groceries, Habits Together Days, Time agenda, Decisions open questions |

A suggestion for a Scene that nobody saved offers to create it from the template. Today such a recipe does nothing.

**Automations** run on the device, never write by themselves and suggest at most once per event. With C-5 these recipes become reliable:

| When | Then |
| --- | --- |
| `book.finished` | offer a line for the Journal |
| `trip.phase_changed` to on the way | offer the travel Scene and a break in Habits |
| `chore.done` with a cost | offer the handoff to Money |
| `decision.reviewed` with a lesson | offer a principle |
| `goal.milestone` | offer a line for the Journal |
| `contact.logged` | show open "things to ask" that were not ticked |
| low energy in the Journal | offer Low-Battery Mode, as today |
| `prayer.answered` | show its story once |

### 4.7 Backup and export

- Archive **version 5** adds `logs` for the seven modules in C-9, and `netWorthRollups`. It reads version 4 and whatever version 4 reads.
- Restore checks the whole archive against every schema **before the first write** (F-03). A record that fails is listed by name and skipped; the rest continues.
- `syncedAt` is not exported. A restored record gets a new one.
- Claims on secret wishes are never exported, and the export says so.
- CSV for: Tasks, Time (`.ics`), Body, Library, People (`.vcf`), Upkeep, next to Habits and Money.
- The Markdown vault gains front matter for new fields and one page per decision, trip, person and work.

---

## 5. Firestore delta

### 5.1 Collections

| Path | Change |
| --- | --- |
| `{root}/{id}/modules/{p}/items/{id}` | gains `syncedAt` (server) and `payload.soon`. Everything else in `payload` is optional and additive |
| `{root}/{id}/modules/{p}/logs/{YYYY}` | **new**, for goals, scripture, decisions, library, people, home, hearth |
| `users/{u}/netWorthRollups/{YYYY}` | already allowed by the rules, **first use**. One mark per month |
| `users/{u}/habitLogs/{id}` | **no longer written.** The rollup holds the same mark. Old documents stay and stay exportable. Halves the cost of a tap |
| `users/{u}/bodyRollups`, `habitRollups`, `journalRollups` | same documents, more optional fields per mark |
| `ledgerMonths` | gains `syncedAt`. No other change to the ledger |
| `circles/{c}/wishlistClaims` | same shape, stricter rule |

No new top-level collection. No document moves. `schemaVersion` stays **1**: the rules require `== 1`, so raising it would block every client that has not updated.

### 5.2 Indexes

```json
{ "collectionGroup": "items", "queryScope": "COLLECTION", "fields": [
  { "fieldPath": "deletedAt", "order": "ASCENDING" }, { "fieldPath": "payload.soon", "order": "ASCENDING" } ] },
{ "collectionGroup": "items", "queryScope": "COLLECTION", "fields": [
  { "fieldPath": "shared", "order": "ASCENDING" }, { "fieldPath": "payload.soon", "order": "ASCENDING" } ] },
{ "collectionGroup": "items", "queryScope": "COLLECTION", "fields": [
  { "fieldPath": "shared", "order": "ASCENDING" }, { "fieldPath": "syncedAt", "order": "ASCENDING" } ] }
```

Every module's collection is called `items`, so three definitions serve all sixteen. A partner's shared profile filters on `shared` and `deletedAt` together; Firestore can merge the first two for that. The own-space change listener needs only the automatic index on `syncedAt`.

**Exemptions that save storage.** Firestore indexes every field inside `payload` twice, including each day in `activity`. An exemption on a map is inherited by its subfields and can be lifted for single ones. So: exempt `payload` on `items`, then allow `payload.soon`, `payload.kind`, `payload.state` and `payload.pinned`, the only fields queried. Exempt `marks` on `logs`. That uses 6 of the 200 single-field settings available without billing.

Deploy indexes at least one release before the first query that needs them. A missing index is an error, not a slow query.

### 5.3 What it costs

Limits: 50,000 reads, 20,000 writes and 20,000 deletes a day, 1 GiB stored, 10 GiB sent a month, for all users together.

Measured on 31 December 2026 in the emulators with the released rules (`tests/emulated/volume.spec.ts`): one person with 2,498 records from two years in all sixteen modules, in a circle of 2, 10 or 50 people.

| Action | Before v3 | v3, measured |
| --- | --- | --- |
| Open a module again, average of 16 | about 600 for 12 modules with 50+ records | 7.9 to 8.1 reads. Time takes 20, the others 6 to 9 |
| First visit to every room on a new device, once | 50 per module | 2,734 to 2,802 reads and 286 to 304 writes, for all of them |
| Giving old records a day of their own, once | – | 242 to 250 reads |
| Dashboard again | 27 (sandbox) | 26 reads |
| A change, seen on a second device | – | 1 write, and 1 read on each device |
| Received per opening | – | about 23 KB |

The size of the circle makes no difference to an opening. In the sandbox (`tests/e2e/quota.spec.ts`), a first dashboard takes 67 reads for a small account and 62 for two years, against a limit of 70. Opened again it takes 25 and 23, against 30.

**A heavy day for one person with two devices, put together from these figures.** 20 dashboard opens × 26 = 520. 40 module opens × 8 = 320. 80 changes × 2 = 160. 15 ledger entries × about 4 rule reads = 60. Together about **1,060 reads and 180 writes**. The free 50,000 reads would carry about 47 people that active. The estimate before the build was 920 reads.

**Storage.** The 2,498 records take 1.27 MB, without indexes. Someone who writes long notes and pages needs more, so this is a lower bound for an active person.

### 5.4 Rules: four changes

`firebase/firestore.rules` is 425 lines. Four additions, each with its own tests, all deny-by-default.

**R-1 Server stamp.** Clients that send `syncedAt` must send the server's own time. Old clients that leave it out still work.

```
function stamped(){return !('syncedAt' in next()) || next().syncedAt==request.time;}
```

Add `&& stamped()` to create and update of items, logs and ledger months, and `'syncedAt'` to the `changed([...])` list for items. The adapter writes the field only on those paths, because summaries, cheers, receipts and audit entries allow no extra keys.

**R-2 Logs.**

```
match /{root}/{id}/modules/{p}/logs/{period}{
  function logged(){return p in ['goals','scripture','decisions','library','people','home','hearth'];}
  function sees(){return logged() && (root=='users' ? mine(id) : access(root,id,p,2));}
  function joins(before){
    let key=next().last;
    return meta() && stamped() && next().id==period && period.matches('[0-9]{4}[b-z]?')
      && next().keys().hasOnly(['id','schemaVersion','revision','createdAt','updatedAt','deletedAt','deletedBy',
                                'purgeAfter','marks','last','syncedAt'])
      && next().marks.diff(before).affectedKeys().hasOnly([key])
      // A new mark is signed by its writer. A corrected one keeps the name it had.
      && (key in before
        ? next().marks[key].by==before[key].by && (before[key].by==uid() || access(root,id,p,5))
        : next().marks[key].by==uid());
  }
  allow get: if sees();
  allow list: if bounded() && sees();
  allow create: if logged() && access(root,id,p,4) && (root=='circles' || mine(id)) && joins({});
  allow update: if logged() && access(root,id,p,4) && (root=='circles' || mine(id)) && joins(resource.data.marks);
}
```

A partner who may open someone's People module sees shared people but **never the log**, because a log mixes shared and private records. No delete.

**R-3 Helping hands.** In a circle, someone with "contribute" can tick what others wrote, and nothing more.

```
function touched(){return next().payload.diff(resource.data.payload).affectedKeys();}
function helps(){
  return root=='circles' && access(root,id,p,4) && level(resource.data.cap)>=4 && changed(['payload','syncedAt'])
    && ((p=='hearth' && resource.data.payload.kind=='grocery' && touched().hasOnly(['checked','boughtOn','boughtBy','activity']))
     || (p=='home' && resource.data.payload.kind=='chore' && touched().hasOnly(['lastDone','lastBy','activity','soon','snoozeUntil']))
     || (p=='tasks' && resource.data.payload.get('assignee','')==uid()
         && touched().hasOnly(['stage','subtasks','activity','doneOn','doneBy','due','soon','spent'])));
}
```

Joined to the item update rule with `||`, after `meta()`, `itemShape()` and the revision check.

**R-4 Honest claims.**

```
allow create: if signed() && circleAccess(c,'hearth',4) && meta() && next().id==claimId && next().itemId==claimId
  && next().author==uid() && next().claimerLabel is string && next().claimerLabel.size()<=80
  && wish().payload.kind=='wishlist' && wish().deletedAt==null
  && next().recipientUid==wish().payload.recipientUid && next().recipientUid!=uid()
  && next().revealAt is int && next().revealAt>request.time.toMillis()+86400000;
allow delete: if signed() && circleAccess(c,'hearth',4) && (resource.data.author==uid()
  || (resource.data.recipientUid!=uid() && !active(c,resource.data.author)));
```

`wish()` is `get()` on `circles/{c}/modules/hearth/items/{claimId}`. The recipient can no longer probe, because the claim must name them and they may not claim. The claimer fixes the reveal day, so changing the wish later opens nothing. When a claimer leaves, someone else can release the claim.

Firestore allows 10 document lookups per single request and 20 per batch. R-4 adds one, R-2 none beyond membership.

**Tests to add** to the 27 emulator tests: stamps from a client clock refused; stamps left out accepted; a log mark in someone else's name refused; two marks in one commit refused; replacing another person's mark refused for contribute, allowed for full edit, and never under a changed name; a partner cannot read any log; a helper can tick a grocery and cannot rename it; a helper can finish an assigned task and not an unassigned one; viewers can do neither; a claim with a wrong recipient, a past reveal day, or on a deleted wish refused; the recipient cannot tell a claimed wish from a free one by any call; an orphaned claim can be released but not by the recipient; a `patch` mark leaves the other fields of that mark in place, in the emulator and in the memory adapter alike.

**As built.** `firebase/firestore.rules` differs from the text above in these points. The owner approved them on 31 December 2026, the wider R-3 fields included.

| Rule | Difference | Reason |
| --- | --- | --- |
| R-1 | A stamp that is not a timestamp is accepted. A ledger month may keep the stamp it had | An older app sends back what it read as a plain map. Refusing that would lose its changes. The queries that ask what changed never see such a value |
| R-2 | In one's own space many marks may change in one commit | A backup brings back a whole year. In a circle it stays one signed mark per commit |
| R-3 | **Wider:** four more fields. Grocery `soon`. Chore `notYet` and `turn`. Task `moved` | Written by the same tap. A finished chore is no longer "not yet" and passes to the next person. A repeating task goes back to its own rhythm |
| R-3 | Narrower: nothing in Trash can be ticked | Not in the text above |
| R-4 | Narrower: whoever wrote a wish cannot claim it, and in a circle its recipient is fixed | Otherwise a wish could be handed to another name to learn whether it is claimed |
| All | Access is worked out once as a number, with the same outcome | A request may take 1,000 steps |

---

## 6. Moving without breaking anyone

An installed app can be weeks old and still run. It hides any record its schema rejects. So:

1. **Reader first.** A release that accepts unknown values, shows records it cannot fully read, and ignores rules it does not know. It writes nothing new.
2. **Writer second,** at least one release and seven days later.
3. **Only optional fields.** New meanings go into new fields, not new values of old ones. Where a new kind is unavoidable, step 1 covers it.
4. **Old fields stay filled.** `sleepHours` next to `sleep.from` and `sleep.to`. `repeat` next to `every`. An old phone keeps showing something true.
5. **Backfill is lazy, by the owner, capped** at 200 writes per person and day. `soon` is filled first for records with a date.
6. **Never automatic for money.** Suspicious liabilities are listed with a suggested correction. The person posts it.
7. **A switch per contract** in `featureEnabled`, so C-1 to C-3 can fall back to today's queries without a release of the rules.

---

## 7. One house, sixteen rooms

### 7.1 What is the same everywhere

- **Material.** Stable ink on paper for anything read. Prints, rims and glaze only from tokens. No live blur. Only `transform` and `opacity` move.
- **Type.** Fraunces for a room's title and the one thing that matters most on it. DM Sans for everything else. `tabular-nums` for every number, date and amount.
- **Colour.** `--water` for a single trace, `--series-1..4` for at most four, `--sun` only for small marks, status colours only for status, `--scope` and `--status-shared` only for audience. No raw values.
- **Layout.** One heading, one lead figure or list, then the rest. Phone: one column, the daily action within thumb reach, 2.75rem targets. Tablet: list and detail from 820 px where a record has depth. Laptop: content up to its measure, with a second column that earns its place. Never four equal cards.
- **Motion.** `--tap` for touch, `--reveal` for opening, `--draw` once per chart per visit. Nothing loops. Reduced motion, Lighter glass and Low-Battery Mode all give still pages.
- **Words.** Plain, short, never disappointed. "Carried over", not "overdue". "Not yet", not "missed". Red is for errors and deletion, never for a person's behaviour.
- **States.** Waiting: the shape of what comes, only if nothing is known. Empty: one sentence and one action. Filtered to nothing: say which filter, offer to clear it. Denied: who can open it. Failed: what still works, and Retry. Offline: a quiet mark, everything still usable.
- **Keyboard.** `n` new, `/` find, `j` and `k` move, `Enter` open, `x` tick, `e` edit, `t` today, `Esc` close. The same in all sixteen, listed under `?`. Letter keys act only when no field has focus.
- **Touch.** Swipe is a shortcut, never the only way. Long press opens the same menu as the "more" button.

### 7.2 What makes each room itself

| Module | It is a | Signature element | Rhythm of the page | It never becomes |
| --- | --- | --- | --- | --- |
| Habits | morning ritual tray | one ring that fills, then rests | short, repeated, round | a streak scoreboard |
| Tasks | clear desk with a day sheet | the day sheet: ordered lines and a capacity edge | tight lines, one page a day | a project tool |
| Goals | path up a hillside | the path, with milestones as stones | slow, one goal per view | a wall of meters |
| Time | almanac | the week as a tide of blocks | a strict grid, soft content | a meeting manager |
| Notes | good paper | the page itself, measure 64ch | wide margins, nothing moves | a database |
| Journal | evening page | a day written as moments | the most empty space of all rooms | a questionnaire |
| Scripture | illuminated study desk | an initial and a margin for notes | text column with margin, vertical | a points system |
| Decisions | executive journal | the sealed reasoning and its later review | two facing pages: then, and now | a scoring sheet |
| Money | private bank statement | ruled columns, right-aligned figures | dense, still, exact | a trading screen |
| Insights | observatory | one finding stated as a sentence, chart under it | few figures, much white | a report builder |
| Body | vitality instrument | sleep bars across midnight, one gauge | fine lines, small numerals | a medical device |
| Library | private reading room | spines set in type, thickness by length | shelves, horizontal | a shop |
| People | address book and letters | a hand-set name and a year of small marks | folio: list left, letter right | a CRM |
| Travel | journey dossier | tickets with a stub, days as a spine | chapters by day | a booking site |
| Upkeep | house manual | rooms as a plan, labels on things | cards like index tabs | a ticket queue |
| Hearth | kitchen table | the week laid as places, the list on paper | generous rows, warm stock | a shop checkout |

Take away every icon and title, and each room should still be recognisable from its layout. That is the test in the visual passes.

---

## 8. Decisions for the owner

None blocks the start. The recommendation applies unless someone objects before the phase that needs it.

| Question | Recommendation | Needed in |
| --- | --- | --- |
| Look up books online (Open Library)? Titles would leave the device, and the security header must allow the host | No. Offer import from a file. Revisit as a separate, opt-in switch | Phase 5 |
| Cycle tracking in Body? | Yes, off by default, mine only, no predictions about fertility | Phase 5 |
| Liturgical seasons in Scripture? The dates can be calculated; no texts are involved | Yes, off by default | Phase 4 |
| Stop writing `habitLogs`? | Yes. Nothing reads it except backup, and the rollup has the same content | Phase 1 |
| Photos and receipts? Cloud Storage needs the paid plan | No. Links only | — |
| Enforce sealed capsules in one's own space? Then a backup could not contain them | No. Say "hidden until", not "locked" | Phase 4 |
