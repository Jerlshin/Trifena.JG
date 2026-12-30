# 10 · Version 1.0

All eight modules are complete. Trifena runs on Firebase Hosting, Auth and Firestore on the Spark plan, with no paid API, server function or tracking script.

## Reproduce the checks

```sh
PATH="$PWD/.firebase/java25/Contents/Home/bin:$PATH" npm run verify:release
```

You need Node 22 or newer, Playwright Chromium and Java 25. To look around without a Google account, run `TRIFENA_FORCE_LOCAL_SANDBOX=true HOST=127.0.0.1 PORT=4173 npm start` after a build.

| Gate | Result |
| --- | --- |
| TypeScript, Biome, dependency-cruiser | No errors, warnings or forbidden imports |
| Vitest | 132 passed |
| Firestore emulator | 25 passed |
| Playwright with axe | 34 passed, no WCAG 2.1 A or AA violations |
| Core shell | 134 KB gzip, limit 180 KB |

The browser suite fills an account with four months of data and opens every page and inner tab on desktop, tablet and phone, in light and dark. Each page is checked for accessibility, elements covering each other, sideways scrolling and script errors.

## What each module costs to load

Modules download only when they are on. Gzip sizes in KB:

| Money | Scripture | Habits | Journal | Insights | Notes | Goals | Tasks |
| ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| 19.9 | 12.8 | 12.7 | 10.1 | 6.9 | 6.3 | 5.2 | 4.2 |

## Firestore budget

[Measured in the browser](../tests/e2e/quota.spec.ts) for an account with all eight modules on, four months of history and one circle. Add about 10 reads per visit for the profile, preferences and module settings.

| Page | Document reads |
| --- | ---: |
| First dashboard of the day | 48 |
| Dashboard after that | 18 |
| Insights | 24 |
| Money, twelve months | 20 |
| Habits, Goals, Scripture | 19 each |
| Journal | 6 |

| Action | Reads | Writes |
| --- | ---: | ---: |
| Post a money entry | 0 | 3 |
| Save a daily check-in | 1 | 2 |

Someone who opens the dashboard 20 times and visits 20 pages a day uses roughly 1,200 reads. The free plan allows 50,000 a day for the whole project. Security-rule lookups in shared circles are billed on top.

## How it works

**Money.** An entry is never edited. Posting writes the entry, its month and the wallet balances in one commit, and the security rules refuse the commit unless all three agree. A correction posts the exact opposite and then a new entry. "Check the books" adds up every entry and compares the result with each balance.

**Exchange rates.** The first person who needs rates on a UTC day fetches them from Frankfurter, or from the currency-api mirror if that fails, and caches them for everyone in `/fxRates/{day}`. Each entry keeps the rate it was posted with. The stronger currency is always the unit, so rupiah to euro keeps full precision.

**Sealed notes.** Sealing moves the text into a separate document in one commit. In a circle, the rules keep it closed to everyone except its author until the unlock moment on the server clock.

**Shared questions.** Everyone can see who has answered. The rules release an answer only to someone who has already written their own.

**Insights.** Comparisons need at least 14 paired days. They use rank correlation, allow for days that resemble their neighbours, correct for the number of pairs compared, and are shown with a range. On random data with trends in it, fewer than 1 view in 10 shows a false link.

**Scripture.** Only the names and verse counts of the 73-book and 66-book canons ship with the app. Every word of a verse is typed by the person who keeps it.

**Drafts.** Each keystroke is kept on the device and saved after 1.5 seconds of quiet. If a phone closes the page, the text is there next time. Two edits to one note become two notes.

**Backups.** Version 3 covers all modules and still opens versions 1 and 2. A passphrase adds AES-256-GCM encryption with PBKDF2 at 600,000 rounds. Restoring posts money entries again instead of copying balances, never gives anyone access, and changes nothing if any record is unreadable.

## Privacy boundaries

- Personal money, journal and insights cannot be shared at any level. The rules refuse it whatever a grant says.
- A totals-only share shows a daily count out of a total, and never a title, note or amount.
- Access changes in a circle are recorded in an append-only history that only owners and admins can read.
- Signing out waits for changes made offline and refuses to continue until they are saved, because it erases the local copy.

## Known limits

- Anyone signed in can publish the day's shared rate table if they are first. The rules bound EUR, USD, INR and IDR, and each device compares the table with the last one it saw. Other currencies on a new device have no such comparison.
- Trash keeps records for at least 30 days. Nothing is erased automatically, because that needs a paid scheduler.
- Bill payments are reminders and one-tap entries. Nothing is posted without a person.
