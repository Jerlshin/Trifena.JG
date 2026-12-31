# Modules v3: build verification

31 December 2026, branch `feat/modules-v3-functional-depth`. Results are written down as observed.

## What shipped

**Shared fabric.** Whole lists on every device with a server stamp, yearly logs, facts and handoffs between rooms, one capture line for every module, measures and aims for Goals and Insights, eight local automations, six Scenes, sub-features that switch off, and backups that take in every version from v1. How they work is in [the build contracts](06-build-contracts.md).

| Module | New in short |
| --- | --- |
| Habits | Amounts, limits, routines, rests and breaks, a matrix for every day, a year page |
| Tasks | One typed line, projects, real repeats, the day against free hours, logbook |
| Notes | Links both ways that survive renaming, folders, templates, history, sealed letters |
| Money | Left until payday, runway, pace, budgets, bills, statement import, fair splits |
| Scripture | Own passages, plans that wait, learning by heart, prayers. No Bible text is bundled |
| Goals | Reach, reduce, keep up or milestones, own path with a forecast, metrics from other rooms |
| Journal | Moments, feelings, a year in colours, circle questions that open together |
| Time | Agenda, week, month, quarter, blocks, countdowns, calendar files in and out |
| Insights | Findings, own questions, digest for week, month and year, life areas, aims of pinned measures |
| Body | Nights, training, water, medicines and refills, a page for the doctor |
| Library | Nine kinds of work, pace, quotes, import, year in numbers |
| Decisions | Options and forecasts, looking back, calibration, principles, leanings in a circle |
| People | Rhythm of contact, dates, things to ask, gift ideas, contact files |
| Travel | Planning, on the way, looking back, packing, bookings, budget from Money |
| Upkeep | Rooms, turns, devices with papers and costs, printed labels |
| Hearth | Aisles, shop mode, a week of meals, wishes claimed in secret |

## Gates

The complete release gate, run in parts on commit `c98eaf5`:

| Gate | Result |
| --- | --- |
| Types, Biome, design contract | 0 errors, 0 warnings, 156 tokens and 699 classes |
| Module boundaries | 0 violations in 498 modules |
| Unit tests | 2,305 passed |
| Security rules in the emulator | 60 passed |
| App against Auth and Firestore emulators | 10 passed, with circles of 2, 10 and 50 people |
| Browser suite, 3 sizes, light and dark | 368 passed, with axe WCAG 2.1 AA without violations and every reference picture |
| Speed at 350 ms delay | 9 passed. Return visits 90 to 109 ms, changes 4 to 35 ms, changing rooms 13 to 15 ms |
| Bundle | 154,511 of 160,000 bytes at the start |

About 200 reference pictures were renewed. Each page was looked at first, in four of its six size and colour combinations. No threshold was changed.

## Reads and size

Figures for two years of records and circles of 2, 10 and 50 people are in [00, section 5.3](00-master-cohesion-and-architecture.md). In short: 26 reads for a dashboard opened again, about 8 for a room, 1 write and 2 reads for a change with two devices. A heavy day comes to about 1,060 reads and 180 writes, so the free tier carries about 47 people that active. The first dashboard takes 62 to 67 reads. The aim in the plan was 70.

The first download is 154,511 bytes of JavaScript after compression, against a limit of 160,000. Each module is 20 to 59 KB and loads only when it is on.

## Still needs a person

- A screen reader through each daily loop, and a real iPhone and Android phone with the app installed
- Safari and Firefox. Every browser test runs in Chromium
- A label printed and scanned with a camera, and the printed sheets on paper
- Two phones offline at the same time in Habits, dragging with a finger, and a real long press
- Insights, sleep and mood with one's own real data

## Where the build differs from the chapters

The shared differences are in [the build contracts, section 11](06-build-contracts.md), and those of the rules in [00, section 5.4](00-master-cohesion-and-architecture.md). In the modules:

- **Decisions:** a member's own leanings in someone else's circle are not in that member's backup. The owner of the circle has them.
- **Insights:** lines do not draw themselves. Only `transform` and `opacity` may move, and neither can do it well. In the Habits measure the bars count habits kept in part, while the total counts whole ones, as Habits itself does.
- **Habits:** the matrix or the page of one habit is open, not both. `habitLogs` is no longer written, but still backed up and restored.
- **Body:** times for bed and waking save with a button. The chart of nights shows up to 30.
- **Journal:** feelings are counted by year.

## Ready for the four visual passes

Nothing below is missing a function. These are the surfaces the passes in [05, part B](05-implementation-and-visual-pass-plan.md) begin with. Checklists there are untouched on purpose.

| Pass | Surfaces |
| --- | --- |
| 1 Rhythm and momentum | Habits lead ring and matrix, Tasks day sheet and capacity edge, Goals path, Time week and agenda |
| 2 Paper and silence | Notes page and tools, Journal day and year map, Scripture shelf and practice, Decisions facing pages |
| 3 Precision and evidence | Money statement and runway, Insights finding with two lines, Body nights, Library spines |
| 4 Warmth and things | People folio, Travel ticket and Now, Upkeep plan of the house, Hearth week and shop mode |

Known roughness for them: on a phone, board cards in Tasks are narrow and break words over several lines.

## Release

Released on 31 December 2026 from `main` at `752c25d`, on the owner's instruction. Whether a backup of the live account was made first was not confirmed.

Rules and indexes went first. The app followed once all six indexes were ready. Seen on https://trifena-life.web.app right after:

- HTTP/2 200, with the security headers of `firebase.json`, and the page of this build
- Firestore answers 403 without sign-in for users, circles, memberships, rates and wallets
- A missing file answers 404, and files of the previous release are still there
- Headless Chromium at 1440 and 390 pixels: no console, page, network or CSP errors on the welcome page

Not checked live: anything behind sign-in. That needs the owner's account.
