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

On a dashboard `ctx.thrifty` is true, and `everyItem` throws `NotHereYet` for a list this device does not hold in full. One widget once cost 1,983 reads because of this. A widget keeps what it can say from monthly documents and short lists, and names what is still arriving. It never shows a total made from a part.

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

`dashboardQuery` returns `{ filter: { deletedAt: null }, size: 8, order: { by: 'payload.soon' } }` for modules with `soon`.

## 3. Capture

`omnibox: () => import('./capture')`, where the file exports

```ts
export function match(raw: string, ctx: CaptureContext): CaptureCandidate | null;
export async function commit(ctx: SpaceContext, parsed): Promise<CommitResult>;
```

Return `null` unless the line really speaks to this module. A line nobody claims becomes a task when it names a day and a note otherwise. `match` runs on every key press, so it reads nothing.

`CaptureContext` has `today`, `timezone`, `currency`, `spaceType`, `weekStart` and `index`, the titles of all records, for matching names. `commit` returns `{ ok: true, uri, label, undo }` or `{ ok: false, why }`. The notice repeats `label`, so it must say what was really stored. Use the readers in `shared/capture`. Use `keep(ctx, plugin, item)` from `@core/data/save` to store, so events and `soon` match those of a form.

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
- **Days (C-8).** `useDays(range)` from `@core/river/gather` returns `{ events, missing }`: what every room says about those days, and the names of rooms that could not answer. `TimelineEvent` has `at` ("14:00"), `minutes` and `endDate`.
- **Measures (C-13).** Series and goal metrics may carry `better`, `scale` and `usual`.

## 6. Backups

Version 5 carries `items`, `logs`, module rollups, ledger entries and `netWorthRollups`. Versions 1 to 4 open as before. A restore checks every module before its first write. A record that cannot be read is named and left out, and the rest is restored. A month or year that exists already gets its missing marks back.

A new collection is in the backup once it is listed in `extraCollections` in `src/core/plugins/live.ts`.

## 7. Lists inside a record

Give each entry an `id`. Two people changing different entries at the same moment then both win (C-11). `entryId()` from `@core/data/documents` makes one.

## 8. Where the build differs from 00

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
