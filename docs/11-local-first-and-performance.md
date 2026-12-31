# Local first: how Trifena stays fast and never gets stuck

Written on 31 December 2026 with the performance release. The rules that follow from it are in section 8 of [AGENTS.md](../AGENTS.md).

## How it works now

1. **The page.** The service worker asks the network for the page and waits at most 250 ms. After that it opens the kept page together with the code it was released with. The newer release takes over on the next visit.
2. **The first frame.** `boot.ts` remembers who was here and how their workspace was arranged. The theme, shell and layout are drawn from it. Firebase confirms the account in the background and corrects it if needed.
3. **Records.** `LocalDocuments` (`src/core/data/local.ts`) is the copy every screen reads from. It starts with the rows of the last visit, listens to Firestore, and keeps a list open for five minutes after someone leaves it.
4. **Changes.** `put` shows a change in the same call. It is written to the outbox before the call returns and removed once Firestore has it on disk. A refusal takes the change back and offers another try. If the record moved on elsewhere, the same edit is made again on top of the newer copy.
   - **Two people, one field.** A form saved with `edit` never replaces what someone else wrote in the same field. Their words stay, everything else is saved, and a notice that does not go away by itself offers “Use mine”. For a tick or another small change made with `update`, the later one wins.
   - **In order.** Changes to one record go one after the other. The rules only count revisions, so a second change could otherwise be accepted where the first was refused.
   - **Offline.** Firestore queues a change without an answer. An edit to an existing record stays in the outbox until the server has decided, also when the page is closed meanwhile.
5. **Code.** Pages, widgets and capture forms load through `loadable`. Hovering, touching or focusing a destination starts its download. The modules that are switched on follow while nothing else is happening. A module that is off is never fetched.

`repo.write` still waits for the server. It is for changes other people depend on: joining, approving, sealing a note, answers that open for everyone at once, claiming a gift.

## Root causes

| What people saw | Cause | Now |
| --- | --- | --- |
| “Something went wrong! Show Error” | A release removed the old hashed files. The host answered a missing script with the page itself, marked as immutable for a year, and the service worker kept it. Nothing handled the failed import, and `React.lazy` remembers a failure | Missing files are a 404. Only real scripts are kept. The last releases stay on the host. A missing part reloads the page once, then shows a page in plain words |
| Stuck on “Opening your space…” | The page waited for the account check, then the workspace code, then profile, preferences and module list one after the other, with no limit on any of them | Drawn from this device. Every wait has a limit and a way out |
| Two or three seconds on every visit | The same chain ran in full for returning people | Same |
| A working app replaced by an error page | A failed background refresh counted as a failed start | The app keeps what it has |
| Skeletons on every return to the dashboard | Listeners were closed on each change of page and the cache key named the list of modules | Lists rest for five minutes and are kept between visits |
| Slow theme, scene and module switches | The interface changed only after the server had confirmed | Changed at once, sent as single fields |
| 300 ms of skeleton for code that took 10 ms | React keeps a suspended placeholder on screen for 300 ms | `loadable` does not suspend |
| Ledger opening in two round trips | One listener for each of twelve months | One list for the year, and fewer reads |
| A save button nobody could press for five seconds | Notices about the last action lay on top of the next sheet’s buttons | Notices move to the top while a sheet is open |

Also fixed on the way: a failed listener looked like an empty list and never tried again; an offline start could write default settings over real ones; edits were compared by clock time between devices.

Every live query was checked against the rules and indexes. All of them filter by equality and sort by document id, or read Trash by `deletedAt`, so no composite index is missing.

## Results

Measured in headless Chromium at 1440 × 900 against the Firebase emulators, with 350 ms added to every round trip to Auth and Firestore and 50 ms to every file. The previous release was measured the same way.

| | Before | After |
| --- | --- | --- |
| Return visit, dashboard with widgets | 3,725–4,179 ms | 107–123 ms |
| Return visit, server never answers | Still waiting after 25 s | 107 ms |
| First visit on a new device, dashboard with widgets | 4,410–4,654 ms | 2,537 ms |
| Theme or scene change | 398–405 ms | 16 ms |
| Back to the dashboard | 712–875 ms with a skeleton | 14–16 ms |
| Ledger, again | 667–780 ms with a skeleton | 15 ms |
| Firestore reads, first and repeated dashboard | 66 and 28 | 63 and 27 |

`tests/e2e/speed.spec.ts` guards this in the sandbox at 350 ms: return visits under 500 ms, everyday actions and warm pages under 100 ms with no placeholder and no second read, a server and a device storage that never answer, an offline start, a tick followed at once by a closed page, and missing code with and without a cure. It runs by itself because timings mean nothing next to other browsers.

The real Firestore adapter was also driven through a browser against the deployed rules: a new account, ticks, tasks, a ledger entry, module switches, two devices at once, an offline change delivered later, a page closed in the same instant as a change, and signing out. The database was read directly after each step.

## Whole lists

Added with modules v3. A list used to hold its first fifty records, so a total could be wrong without saying so. Now each module's list is kept in full on the device (`src/core/data/mirror.ts`).

- **The first time** it is read page by page. Each page is kept, so an interrupted read goes on where it stopped.
- **After that** a listener asks only for what is new since the last answer. The question goes by `syncedAt`, a time set by the server, because clocks of devices disagree. Opening a list of thousands again costs one read plus whatever changed.
- **Older apps** do not send a stamp. A quick look at recent edits once a day and a count of everything once a week find what they wrote. A list that disagrees with its count is read again.
- **A total** says so when something is missing. `whole` on a list and `repo.all(path)` tell a view whether it may add up.
- **A dashboard** never reads a whole list for one number. It reads the few records wanted soonest, ordered by `payload.soon`, and says what is still arriving.

| Two years of records in all sixteen modules, sandbox | Before the limit on dashboards | Now |
| --- | --- | --- |
| First dashboard on a new device | 1,983 reads | 62 |
| Dashboard again | 72 | 23 |
| Most modules, second visit | 3 to 4 | 3 to 5. Time takes 17 |

`tests/e2e/quota.spec.ts` measures this and fails above the limits.

**Sums over other rooms.** An expense, a noted call or a month of marks is not a record in a list, so `index` does not move with it. `useNoted(repo)` does. Whatever adds up another room's numbers listens to both.

## The real rules in a browser

`npm run test:emulated` runs the built app against the Auth and Firestore emulators with the rules that are deployed. It counts what goes over the wire and fails on any refusal. It covers every room, circles of 2, 10 and 50, one change reaching a second device, clashing edits made offline, a wish the recipient cannot find out about, and two people shopping from one list. It needs Java, as `npm run test:rules` does.

## Decisions worth knowing

- **No single-tab fallback.** If Firestore’s storage hangs it starts again in memory. A single-tab cache opens the same storage and would hang as well. The outbox keeps changes safe meanwhile.
- **Old files stay for a while.** `scripts/carry.mjs` runs before each deploy and brings along the files of the last three releases, up to 45 days old. They are not part of the offline copy.
- **No blur behind sheets.** A filter over the whole screen is redrawn on every frame below it. A deeper veil in both themes does the same job. This changed twelve reference images and nothing else.

## Live

Released from `main` at `f7b0c04` to <https://trifena-life.web.app> on 31 December 2026 and checked there, signed out:

| Check | Observed |
| --- | --- |
| `/`, `/p/money`, `/sw.js` | HTTP/2 200, revalidated every time. `index.html` is byte for byte the verified build |
| A script that does not exist | 404, `no-cache`. The previous release answered 200 with the page, marked immutable |
| Files of the previous release | All 91 still served with the right type |
| Service worker | Takes over at once, clears outdated caches, navigation preload on |
| Firestore REST without signing in | 403 for users, circles, notes, memberships and invites |
| Console errors, page errors, failed requests, policy violations | None in six visits |

| Homepage, headless Chromium | DOMContentLoaded | LCP | Interactive |
| --- | --- | --- | --- |
| Desktop 1440 × 900, first visit | 1,166 ms | 1,776 ms | 1,388 ms |
| Desktop, repeat visits | 275–277 ms | 392 ms | 392 ms |
| Pixel 7, Fast 4G, processor slowed 4×, first visit | 830 ms | 2,500 ms | 1,068 ms |
| Pixel 7, repeat visits | 195–199 ms | 492–512 ms | 424–436 ms |

“Interactive” is the latest of first paint, DOMContentLoaded and the end of the last long task. These are single runs from one connection. The first LCP is the landscape on the homepage.

The original crash was replayed locally with the two real builds: a tab stayed open on `0ac4187` while this release replaced it. Tasks, Connections, Manage modules, Settings and The River all opened in the old tab, nothing was asked for in vain, and the next visit was the new release with its records kept.

## Not verified here

- Signed-in timings on the live site. No account was used there. The figures under Results come from the emulators with added latency.
- Physical phones and a real slow connection.
