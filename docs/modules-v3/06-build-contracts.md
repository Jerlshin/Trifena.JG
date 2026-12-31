# 06 Build contracts

What the modules v3 build actually provides, for whoever writes a module. [00](00-master-cohesion-and-architecture.md) says why. This page says how to call it. Where the two differ, the last section says so and gives the reason.

---

## 1. Records

`useItems<T>(plugin)` gives **every** record of the module, not the first fifty.

| Member | Meaning |
| --- | --- |
| `items`, `deleted` | all live records, all in Trash |
| `whole` | true when nothing is missing. On a dashboard only the few records wanted soonest may be here |
| `ready` | something is known, even if from an earlier visit |
| `canAdd`, `canEdit(item)`, `canHelp(item, fields)` | what this person may do. `canHelp` covers rule R-3 |
| `save(item)` | new record, or a whole one |
| `update(item, patch, say?)` | change some fields. With `say`, a notice offers Undo |
| `edit(opened, draft)` | save a form that was open for a while. Refuses when both changed the same field |
| `trash(...items)` | soft delete, with Undo |

`save`, `edit` and `update` return `undefined` when nothing was kept, and a notice says why. Keep the form open in that case, and close it at once in every other.

Every save fills `payload.soon`, checks the record against the module's schema and announces what happened. Do not call `emitCoreEvent` for something a manifest can say through `happened`.

Never fall back to the first row when an id was asked for. `useOpenRecord(model, plugin)` returns `{ active, open, missing }`. The shell says when an address names a record that is gone, and lists records this version cannot read under every module page. A module does neither.

A total must come from every record. Check `whole`, or use `await repo.all(path)`, which rejects when something is missing.

On a dashboard `ctx.thrifty` is true, and `everyItem` throws `NotHereYet` for a list this device does not hold in full. When the dashboard's own question did not come back full, one count (one read) decides first: a list of eight or fewer is read after all. One widget once cost 1,983 reads because of this. A widget keeps what it can say from monthly documents and short lists, and names what is still arriving. It never shows a total made from a part.

`useSpace().unseen` lists the modules whose records are not all here yet. `Related` uses it to offer a wider search. A stored result keeps the modules it could not count in `missing` and is made again once one of them has left `unseen`. `weeklyReport` from `@core/insights/digest` returns `{ lines, missing }`. Name what is missing: a number left out without a word looks as if nothing had happened.

## 2. What a manifest may declare

| Field | Contract | Purpose |
| --- | --- | --- |
| `soon(payload, today)` | C-1 | the next day this record wants to be seen, or `undefined`. Works from the record and today's date only |
| `finished(before, after)` | C-5 | true only when the record was just finished. Fires `record.completed` |
| `happened(before, after)` | C-5 | names of the finer events, such as `book.finished` |
| `helps(payload, uid)` | R-3 | the fields someone may change on another person's record in a circle. The rules hold the same list |
| `accepts` | C-7 | which draft fields its capture sheet can take over |
| `factsProvider` | C-6 | comes by itself when `insights.ts` exports `facts` |

Modules with a yearly log are listed once, as `logged` in `src/core/connections/model.ts`.

`live(spec, views)` takes the lazy parts: `route`, `widget`, `capture`, `omnibox` and `insights`. Nothing of a module but its manifest is in the first download, so keep manifests small. Parsing belongs in the file behind `omnibox`.

`dashboardQuery` returns `{ filter: { deletedAt: null }, size: 8, order: { by: 'payload.soon' } }` for modules with `soon`. While records of earlier versions have no such day, half as many of them fill up a list that came back short, in no order at all. `rest` names another number, and 0 leaves them out. When a widget asks a question of its own, use the same filter and size here, so that one list answers both.

## 3. Capture

`omnibox: () => import('./capture')`, where the file exports

```ts
export function match(raw: string, ctx: CaptureContext): CaptureCandidate | null;
export async function commit(ctx: SpaceContext, parsed): Promise<CommitResult>;
```

Return `null` unless the line really speaks to this module. A line nobody claims becomes a task when it names a day and a note otherwise. `match` runs on every key press, so it reads nothing.

`CaptureContext` has `today`, `timezone`, `currency`, `spaceType`, `weekStart` and `index`, the titles of all records, for matching names. `commit` returns `{ ok: true, uri, label, undo }` or `{ ok: false, why }`. The notice repeats `label`, so it must say what was really stored. Use the readers in `shared/capture` (section 8). Use `keep(ctx, plugin, item)` from `@core/data/save` to store, so events and `soon` match those of a form.

## 4. Logs

`src/core/data/logs.ts`. One document a year at `modules/{plugin}/logs/{YYYY}`.

- `useLog<M>(plugin, years)` gives `open` (false in someone else's space, where logs are never read), `marks`, `ready`, `settled`, `write(day, key, mark, say?)`, `patch(day, key, fields)`, `remove(day, key, say?)` and `change(day, key, mark, patch?)`.
- An entry taken back stays as `{ by, gone: true }`, so Undo can bring it home. `marks` leaves those out. `by` is filled in and never changes.
- `logChange(...)` gives a `Change`, to commit an item and its mark together.
- `readLog<M>(ctx, plugin, range)` is for `insights.ts`.
- `logKey(...parts)` joins parts with `_` and removes characters a field name may not hold.

Rollups such as `bodyRollups` take `{ mergeKey, patch: true }` on a `Change`. Only the named fields of that mark are sent. `null` removes a field.

## 5. Between modules

- **Facts (C-6).** `insights.ts` may export `facts(ctx, query)`. Screens show them with `<Facts about={{ tag }} />`, `{ uri }` or `{ day }`.
- **Handoffs (C-7).** `const hand = useHandoff('decisions')`, then `hand('tasks', draft, item)` returns a function, or `undefined` when the target is off. Hide the button in that case. A capture component receives `draft` and starts `links` with `linksOf(draft)`.
- **Sums over other rooms.** `useFacts`, `useDays` and linked goals ask again when a record changes (`index`) and when a ledger, a log or a month of marks does (`useNoted(repo)`). A page that adds up another room's numbers itself has to listen to both.
- **One measure.** `listMetrics(context, only)` is called with a name when one measure is wanted. Answer it without reading a whole list where you can. A measure whose record is archived or gone must still be missing.
- **Aims.** `insights.ts` may also export `aims(ctx, { plugin, id })`: what someone wants to reach with a measure, per month. A chart asks with `useAims(plugin, id)` and draws a line. Goals answers.
- **Days (C-8).** `useDays(range, plans?)` from `@core/river/gather` returns `{ events, missing }`: what every room says about those days, and the names of rooms that could not answer. `TimelineEvent` has `at` ("14:00"), `minutes` and `endDate`. A module whose timeline only holds what was logged sets `onlyLogs`. A page of plans passes `plans` and then never asks it. A module that holds both gets `plans` as the third argument of `timeline` and leaves out what was logged.
- **Measures (C-13).** Series and goal metrics may carry `better`, `scale` and `usual`.

## 6. Backups

Version 5 carries `items`, `logs`, module rollups, ledger entries and `netWorthRollups`. Versions 1 to 4 open as before. A restore checks every module before its first write. A record that cannot be read is named and left out, and the rest is restored. A month or year that exists already gets its missing marks back.

A new collection is in the backup once it is listed in `extraCollections` in `src/core/plugins/live.ts`.

## 7. Lists inside a record

Give each entry an `id`. Two people changing different entries at the same moment then both win (C-11). `entryId()` from `@core/data/documents` makes one.

## 8. Reading text: `shared/capture`, `shared/repeat`, `shared/calendar`, `shared/contacts`, `shared/stats`, `shared/csv`

Each reader returns `{ value, start, end, text }` or `null`. `without(text, ...found)` gives the rest, which is the title. A repeat, a weekday or an amount means the same in every module because all of them read it here.

- **Order matters.** Read the repeat before `findDay`: "monthly until 12 May" is not due on 12 May. Read Scripture before clocks: "John 3:16" is also 03:16. Read money before clocks after a word like "spent".
- Remove the verb yourself ("spent", "slept"), or hand it to `without` as a found piece.
- A bare weekday is never today. "next fri" is the Friday of the next calendar week. `findDay(text, today, { past: true })` for what already happened.
- "every mon and thu" gives no day. Use `RepeatFound.first`.
- `Repeat` does not hold the day of the month. Store `anchor` beside it for "the 31st" and pass it on.
- `lateNext(rule, due, today, anchor)` moves once, to the first date of the rhythm after today. If one date was moved by hand, pass the original due date.
- `!urgent` and `!1` are high, `!2` normal, `!3` low. "kr" counts only when the home currency uses it.
- In a calendar `endDay` is the last day included. `parseCalendar` returns `unsupported` with a reason and, where possible, the single event to offer. `describe(rule)` is English only.
- These files are heavy (capture 10.8 KB, calendar 8.8 KB gzip). Never import them from a manifest.

## 9. Writing: `@core/writing/Writing`

One surface for every long text. Props: `value`, `onChange`, `label` (required), `index`, `links`, `self`, `survey`, `onLinked(item, label)`, `onOpen({ id, pluginId })`, `onCreate(title)`, `modes`, `readOnly`, `max` = 40,000, `extra` for the `/` menu, `onLine(line, text)` for "make a task of this line", and a `ref` with `focus`, `jump`, `insert`.

```tsx
const { row, patch, current } = useDraft<Note>(item, path, {
  place: 'Notes',
  derive: (n) => ({ ...n, links: references(n.body, index, n.links, space.root) }),
});
<Writing key={item.id} label="Note body" self={item.id}
  value={row.payload.body} onChange={(body) => patch({ body })}
  index={index} links={row.payload.links} survey={survey} onOpen={jump}
  onLinked={(to, label) => patch({ links: linked(current().payload.links, to, label, space.root) })} />
```

- Reading only: `Writing readOnly`, or `Prose` with `onWikiLink` and `leads`.
- `Versions` from `@core/writing/History` lists earlier texts of this device. Call `dropVersions(uid, path, id)` when a text is sealed or deleted for good, or its earlier text stays readable here.
- `Compare` from `@core/writing/Compare` puts two copies side by side. Flush the copy first, save the result into the original with `saveRevision`, then move the copy to Trash.
- Renaming: save `renamed(body, old, new)` and pass `linked(links, target, newTitle, root)` as the earlier links. Otherwise the address can be lost.
- Suggestions have the role `option`.

## 10. Drawing: `src/design-system`

Import each form from its own file. A form costs nothing until a module uses it. `/design` in the dev server shows all of them with normal, single, missing, extreme and long data.

Every form takes `label`, and unless noted `finding`, `need` and `table`. `finding` is the sentence above the drawing, written out in full. `need` replaces the drawing with words at the same height when there is too little data. The table is built only when someone opens it.

| Form, file | Besides those | For |
| --- | --- | --- |
| `Gauge` | `value, format, low?, high?, usualLabel?, min?, max?, target?, second?, vertical?` | one number against its usual range or a limit |
| `Radar` | `spokes: { id, label, now, usual?, intent? }[], max?, format, names?` | three to eight areas on one scale |
| `Scatter` | `points: { id, x, y, size?, label, recent?, low?, high? }[], x, y, diagonal?, quadrants?, middle?, open?` | two measures together, calibration, mood and energy |
| `Runway` | `points: { day, value, low?, high?, label? }[], past?, today, format, floor?, target?, smooth?` | what lies ahead: cash, or a forecast with `smooth` |
| `Freshness`, `FreshnessBar` | `rows: { id, label, since, every, words?, open? }[]` | things with a rhythm. The bar stands in one row and takes no `finding` |
| `Shelf` | `spines: { id, title, by?, length?, format, done?, group? }[], unit?, open, most?` | books and other works |
| `Spans` | `axis: 'minutes'` or `'dates'`, `rows: { id, label, from, to, tone?, kind?, marks? }[], usual?, today?, near?` | nights, trips, goals over months |
| `WeekGrid` | `days, blocks: { id, day, from, to, title, tone?, kind?, fixed? }[], allDay?, now?, open?, create?, move?` | a week that can be edited. Times in minutes, `to` may pass 1440 |
| `Month`, `WeekPlaces`, `YearMonths` (`Month.tsx`) | `entries` or `places`, `open?`, `turn?` | a calendar month, meals of a week, renewals of a year |
| `Trend`, `Columns` (`Charts.tsx`) | `labels, series, format, target?, band?, notes?, shade?, open?`; `scales="own"`; `stacked` | change over time, totals per day or month |
| `Bars`, `Spark` (`Charts.tsx`) | `rows, format`; `values, label` only | ranked amounts, a small line in a row |
| `Heat` | `range, values, layout?, steps?, breaks?, marks?, say?, onOpen?` | daily values over weeks or a year |

- `tone` is a fixed series colour, 1 to 4. `kind` is `solid`, `outline` or `hatched`, so nothing depends on colour alone.
- A path with milestones is a `Trend` with an array as `target` and `notes` of the kind `stone`.
- One tab stop for each form, then arrow keys, Home and End. In `WeekGrid`, Enter creates or opens, Space lifts and puts down, Shift with an arrow changes the length. There is no dragging by touch, so offer a form as well.
- At most four series in one chart. Chart rules stay in `charts/*.css`, your layout goes into `life/<module>.css`.

## 11. Where the build differs from 00

| 00 says | Built | Why |
| --- | --- | --- |
| Two releases, a week apart | One release that writes nothing an old app misreads | The owner asked for one release. New meanings sit in new optional fields, and new kinds are ones an old app hides instead of misreading |
| New automation events are new values of `trigger.event` | They go into a new field, `trigger.on` | An old app refuses preferences with an unknown value and could not start |
| A bill with `flow: 'in'` is income | Income is a record kind of its own, `payday` | An old app would have counted income as a bill |
| Matchers stay in the manifests | They load with the capture sheet | The first download gets smaller instead of larger |
| Logs take one mark per commit | That holds in circles. In one's own space several are allowed | A backup must be able to restore a year in one write |
| `syncedAt` must be the server's time | A value that is not a timestamp is let through and ignored | An old app sends back what it read, as a plain map. Refusing it would lose that person's edit |
| `payload` on `items` is exempt from indexes | Not in this release. The three new indexes and the exemption of `marks` on `logs` are | Removing the automatic indexes before new ones are ready could break wallet and habit queries for a while. It saves storage only, so it can follow later by itself |
| A wish can be claimed by anyone but its recipient (R-4) | Its author cannot claim it either, and its recipient is fixed | Otherwise a circle owner could rewrite a wish and learn whether it was claimed |
| One count for a whole list | Counts go in stretches of 49 | Rules cannot tell a count from a list, and lists are limited to 50 |

**Reads of a day view.** 00 counts nothing for Time beyond its own list. In fact a page that shows days asks every module once: one read for each list to learn what changed, and one for each month kept by month. With all sixteen modules on that is 22 reads after a break of more than five minutes, and nothing when someone comes back sooner within the app.

**Records of older versions.** They get their `soon` once, at most 200 a day. The device asks for those records one more time on its next visit. `tests/e2e/quota.spec.ts` gives that visit its own limit.
