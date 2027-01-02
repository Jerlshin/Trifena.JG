# Final verification of the design migration

Phase B, closed on 30 December 2026. Every screen of Trifena runs on the design system described in [the visual notes](02-visual-identity-and-design-system.md). [HANDOFF.md](HANDOFF.md) holds the original ledger.

## What moved

| Area | Surfaces |
| --- | --- |
| Modules | Tasks, Scripture, Goals, Journal, Insights, Time, Body, People, Travel, Upkeep, Library, Decisions and Hearth, each with its pages, record sheets, capture form and dashboard widget |
| Platform | Connections with invitations and the permission matrix, The River and Story Mode, Rituals, Forge studio and generated modules, Manage modules |
| Settings | Appearance, Rhythms & Areas, Backup & Restore, Trash, Account & Privacy and the optional AI key panel. Each section has its own address, and Back works between them |
| Shared | Record sheets, sharing, comments, links, tags, dated lists, rows to tick, switches, text that saves while typing, empty, waiting, denied and error states |

## What was retired

- `src/core/ui/Surface.tsx`, `src/core/ui/Figures.tsx`, `src/core/charts/Charts.tsx` and `tests/design-debt.json`.
- Tailwind utility classes. The build now takes only Tailwind's theme and reset, so no utility exists to fall back on.
- The second `Meter`, the second heat map, the duplicated page, button, tab, sheet, empty and command palette rules, `.surface-card`, `.verse`, `.board` and every other selector no view used.
- Unused exports and the unused `@radix-ui/react-dropdown-menu` package. No package was added.

## What stops it from coming back

| Gate | Fails on |
| --- | --- |
| `npm run check:design` | A class the system does not draw, a Tailwind utility anywhere in a string, raw colour, layer, spacing, radius or motion values, inline appearance, unknown tokens, one selector defined in two files |
| `npm run check:deps` | Cross-plugin imports, Firebase outside its adapter, a new forwarding file, direct use of the Radix switch, checkbox, select, menu or popover, cycles |
| `npm run lint` | Biome including its accessibility rules |

Each new rule was tried against a deliberate violation and refused it.

## Defects found and fixed on the way

| Where | What was wrong |
| --- | --- |
| Saving | A second quick edit could be refused because it carried an old revision. A form now saves only the fields a person changed, on top of the newest copy. If someone else changed the same field, nothing is overwritten and the form stays open |
| Rituals | Jar notes opened at midnight UTC instead of local midnight, and a list longer than 50 was cut off |
| Forge | Money was added as decimals, skipped numbers were saved as 0, two fields with one name overwrote each other, ratings were summed, and the widget total covered only the rows on screen |
| The River | Events with a prefixed id did not open |
| Trash | A single tap deleted for good. Every permanent deletion now has a second, named step |
| Connections | Leaving or disconnecting took effect on one tap. It now asks first |
| Travel | Every new booking was saved as a flight on the first day of the trip. Kind and date are now chosen |
| Insights, Body, Hearth | Wrong averages and weekly totals, and a page that opened empty in some states |
| Quick Capture | The action tabs collapsed on phones |

Two independent reviews of the whole change ran before release. They found faults in the migration itself that a green test run had not shown. All were fixed:

| Where | What the review found |
| --- | --- |
| Saving | The first repair above lifted any stale copy to the next revision, so a form left open could overwrite someone else's change |
| Notes, Scripture | Move to Trash straight after typing failed, while the message said it had worked |
| Forge | Creating a module failed on live Firestore once a field's kind had been changed. A changed entry date left its activity on the old day, and an amount typed as `12,50` was not read |
| Body | A value typed just before pressing a button could be lost. Days older than two weeks could not be opened |
| Rituals | An answer could stay on "waiting" until the page was opened again |
| Hearth | West of UTC, a gift claim could show on the evening before its day |
| Goals | Resting and reached goals could not be read in full, and the page kept scrolling back to a goal opened from search |
| Library | Editing an article, podcast or film with an old length changed its progress |
| Settings, Manage modules | The keyboard lost its place after a change |
| Trash | Each permanent deletion read every module again |

## Results

| Check | Result |
| --- | --- |
| `npm run verify:release` | Passed from start to finish |
| Unit tests | 204 in 21 files |
| Firestore rules, emulator | 27, covering private walls, isolated summaries, wishlist surprises, clock locks, exchange-rate bounds and permanent deletion |
| Browser suite | 74, including 228 reference images |
| First load, gzip | 137,331 bytes against a budget of 160,000 (137,006 after Phase A) |
| Largest modules, gzip | Money 21.2 KB, Scripture 15.6 KB, Habits 14.0 KB, Journal 11.7 KB. The others are 4.0 to 8.2 KB |
| Modules that are off | No byte in `index.html` or the offline precache |
| Dashboard reads, seeded account | 66 on the first opening of a day (limit 70), 28 on return (limit 30). No page needs more than 34 |

## Reference images

The 54 Phase A images still hold, except `820-light-reading` and `820-dark-reading`. Those two show the sharing controls of a note, which were rebuilt with the other shared record controls. No threshold changed. 174 images were added for 29 further views. All 228 are Darwin Chromium images. Each view is also checked for WCAG 2.1 A and AA violations, overlapping rows and sideways overflow.

## Security policy

Firestore rules and indexes are unchanged. The content policy in `firebase.json` and `server/app.ts` is identical, and a unit test compares them. Google Fonts was removed from both because type is self-hosted. `/design` exists only in development: the bundle check fails if it reaches a production file.

## Live

Released from `main` at `0ac4187` to <https://trifena-life.web.app> on 30 December 2026 and checked there:

| Check | Observed |
| --- | --- |
| `/`, `/river`, `/forge`, `/rituals`, `/manifest.webmanifest`, `/sw.js` | HTTP/2 200 |
| Served files | `index.html` and `sw.js` are byte for byte the verified build |
| `/assets/*` | `public, max-age=31536000, immutable`. The page and `sw.js` are revalidated every time |
| Headers | `Cross-Origin-Opener-Policy: same-origin-allow-popups`, `X-Frame-Options: DENY`, `nosniff`, `Referrer-Policy: no-referrer`, and the content policy from `firebase.json` unchanged |
| Firestore REST without signing in | 403 `PERMISSION_DENIED` for user, circle, invite and list requests |
| Chromium at 1440×900 light and 390×844 dark | Homepage, Fraunces, DM Sans, artwork and Continue with Google present. No console error, page error, failed request, policy or WCAG 2.1 AA violation. Only the site's own host is contacted |
| Continue with Google | Opens Google's own sign-in window. No account was used |
| `/design` | Shows the homepage. The workbench is not in production |

## Not verified here

- Signing in with a real Google account, and two real accounts sharing a circle in production. The rules tests cover the access model and the browser suite covers the flow in the local sandbox.
- Physical phones: installed app safe areas, software keyboard, touch and screen readers were checked only through emulated sizes, axe and keyboard tests.
- A call to an AI provider with a real key.

## Living art branch

31 December 2026 · `feat/living-art-elevation` · verified implementation `aa90233` from `main` at `adfe7f3`. [Design and references](../living-art/README.md) · [Engine](../living-art/ENGINE.md) · [Claude Code handoff](../living-art/HANDOFF.md).

The local aggregate `npm run verify:release` exited 0 with the workspace Temurin 25 runtime on PATH. No production deployment, merge, dependency change, Firestore rules or index edit was made for this milestone.

| Check | Local result |
| --- | --- |
| Strict TypeScript, Biome, generated contract, dependency rules | Passed. 138 tokens, 318 classes, 210 modules and 1,208 dependencies. Zero dependency violations. |
| Vitest | 225 passing tests across 24 files, including clock boundaries, half-hour offsets, unknown zones, preference compatibility and the semantic colour pairs |
| Client, service worker and server build | Passed. Eager JavaScript 148,981 gzip bytes against 160,000. No plugin entry or plugin install precache. Optional coast prints excluded from install precache and each under 210,000 bytes. |
| Firestore emulator | 27 passing tests across two files in `demo-trifena`. Denied requests are expected in negative scenarios. |
| Playwright app | 85 passing tests, including the seeded axe WCAG 2.1 A and AA checks, audience flows, offline interaction and restoration, keyboard navigation and responsive layouts |
| Visual comparisons | 252 Darwin Chromium images across 1440×900, 820×1180 and 390×844, light and dark. 228 earlier views reviewed and updated plus 24 Mood studio, coast, first-wallet and empty-notebook views. The maximum differing pixel ratio stays 0.0007. |
| Studio and layout checks | Both worlds under all four manual lights scanned on Dashboard. Offline preference change, reload, Auto on resume, reduced-motion change, folded-only rail hints, sheet drag and focus return, native River range and dashboard with 1,000 tasks passed. |
| Estimated document reads, seeded sandbox | Dashboard 63 on first opening and 27 on return, within 70 and 30. Habits 27, Money 12, Journal 7, Goals 27, Scripture 27 and Insights 34. |
| Playwright speed, isolated worker | 9 passing tests. Three usable returns 35.5–65 ms, offline return 42 ms, unreachable server 61 ms. Sampled everyday actions 2–19 ms. Warm page switches 12–15 ms with no placeholder or second read. All original limits retained. |

The cases above used local synthetic data. Physical phone safe areas, software keyboards, touch feel, sustained frame rate, screen readers, real Google sign-in and real multi-account production sessions still need human or hardware verification. Axe does not establish full visual contrast over illustrations. A first offline visit to an optional coast print can show its base colour until the print has loaded online.

## Living art full platform realization

31 December 2026 · `feat/living-art-elevation` → merged to `main` and released to <https://trifena-life.web.app>. [Audit brief](../living-art/AUDIT-READY.md).

All 16 built-in modules, The River, Trifena Forge (studio + generated custom modules), Living Relational Rituals, Connections, Manage Modules, Settings/Backup/Trash/BYOK, Inspector Drawer, Omnibox, and Onboarding now run on the Living Artwork showcase system. The legacy `.page:not(.showcase)` fallback CSS was retired cleanly.

| Check | Result |
| --- | --- |
| Strict TypeScript, Biome, Design Contract, Dependency-Cruiser | Passed. **138 tokens · 366 classes · 0 errors · 0 warnings · 0 dependency violations** (210 modules, 1,210 dependencies). |
| Vitest unit suite | **225 / 225** passing tests across 24 files. |
| Build & bundle audit | **148,981 B** eager JS gzip (budget 160,000 B; +0 B vs. Part 1). Precache 55 entries (2,403.91 KiB); optional coast prints excluded and under 210 KB each; zero disabled plugin chunks in shell/precache. |
| Firestore Emulator rules (`demo-trifena`) | **27 / 27** passing tests across 2 files. |
| Playwright `app` suite | **86 / 86** passing tests, including all **252 Darwin Chromium visual baselines** (`maxDiffPixelRatio: 0.0007`), WCAG 2.1 A/AA axe checks, 0 overlaps, 0 horizontal scroll, Forge custom tracker Art World inheritance, phone Scripture single-page view, and Inspector Drawer Escape focus restoration. |
| Estimated Spark reads (seeded sandbox) | Dashboard **63** first / **27** repeat (limits 70 / 30); Habits 27, Money 12, Journal 7, Goals 27, Scripture 27, Insights 34. |
| Playwright `speed` suite (isolated worker) | **9 / 9** passing tests: return visits **35.3–69.1 ms**, unreachable server **55.8 ms**, offline return **42.1 ms**, everyday actions **2–16 ms**, warm page switches **11–16 ms**. |

### Live production verification (`https://trifena-life.web.app`)

Deployed from `main` (`49fd112`) via `npm run deploy:firebase` (carrying forward 157 files from 2 earlier releases; 0 gone):

| Check | Observed |
| --- | --- |
| `/`, `/river`, `/forge`, `/rituals`, `/manifest.webmanifest`, `/sw.js`, `/art/coast-day.webp`, `/art/coast-night.webp` | **HTTP/2 200**; `/` and `/sw.js` match `dist/client` byte-for-byte with `no-cache, must-revalidate` |
| `/assets/index-dwGHuJou.js` | **HTTP/2 200**, `public, max-age=31536000, immutable` |
| `/assets/nonexistent-verify-check.js` | **HTTP/2 404**, `no-cache, must-revalidate` (never SPA HTML) |
| Security headers | `COOP: same-origin-allow-popups`, `X-Frame-Options: DENY`, `nosniff`, `Referrer-Policy: no-referrer`, `Permissions-Policy`, exact `Content-Security-Policy` match with `firebase.json` |
| Unauthenticated Firestore REST (`users/probe`, `circles/probe`, `invites/probe`, `users`) | **403 `PERMISSION_DENIED`** across all 4 endpoints |
| Live Chromium `1440×900` light & `390×844` dark | **0 console errors, 0 page errors, 0 failed requests, 0 CSP violations, 0 WCAG 2.1 A/AA axe violations**, 0 overflow, `Fraunces` & `DM Sans` loaded, live `Coast` + `Evening` cover preview verified, `/design` workbench absent, 0 external hosts contacted |

Hardware safe areas, virtual keyboards, sustained mobile frame rate, screen readers, and real Google multi-account production sessions remain for human verification.

## Personal OS · 31 December 2026

The [Personal OS release report](../personal-os/RELEASE-REPORT.md) supersedes previous navigation and bundle measurements. The complete release command passed with 229 unit tests, 27 emulator tests, 97 app tests and 9 speed tests. The reviewed matrix now contains 282 comparisons. Automated scans reported no WCAG 2.1 A or AA violations in the tested views. Eager JavaScript was 149,235 bytes gzip. Seeded dashboard reads were 63 first and 27 repeat. The simulated 350 ms connection returned a usable dashboard in 72.2–75.5 ms.

Hardware frame pacing, mobile keyboard and safe-area behaviour, assistive technology and real multi-account sign-in remain manual checks.

The Personal OS merge `e95b86c` is live on [Firebase Hosting](https://trifena-life.web.app). [Live verification](../personal-os/RELEASE-REPORT.md#live-verification) records the exact file, HTTP/2, header, Firestore denial and signed-out Chromium checks.

## Signed-out homepage · 1 January 2027

[Artwork, prompts and interaction boundaries](../living-art/SIGNED-OUT.md) · [Browser checks](../../tests/e2e/welcome.spec.ts)

The change covers the signed-out surface and its existing Google entry points. The sign-in adapter, setup, workspace, modules, rules, indexes and hosting policy are unchanged. The room examples use local state, including the illustration of consent. Signing in still offers the selected world and hour to first-time setup.

The production build for `trifena-life` measured **154,380 bytes** of HTML-referenced JavaScript after gzip, against 160,000. The signed-out chapters are a separate 5,263-byte gzip chunk. No disabled module entered the shell or install precache. The three transparent WebPs total 476,506 bytes. The branch is requested on opening, the swans and book use native lazy loading, and all three travel in the service worker’s offline copy. The full precache is 100 entries, 3,318.66 KiB.

The 24 full-page proofs cover River and Coast in Morning, Golden hour, Evening and Night at 1440×900, 820×1180 and 390×844. The original six cover references were also reviewed and refreshed. The comparison threshold remains 0.0007. In addition to axe, a local Chromium pass hid the text fill and sampled the background pixels inside the text line boxes against the computed ink, using the production Google labels and reduced motion. The lowest ratios across these views were 4.60∶1 for ordinary text and 4.59∶1 for large text. This caught light passing through lettering and a washed-out caption over the warm landscape.

A separate scroll with motion enabled exercised the letter, scene changes and the closing threshold. Checks at 320, 390, 820, 1024, 1440 and 1920 CSS pixels found no horizontal page overflow or clipped controls. Physical touch and battery behaviour, sustained hardware frame rates, assistive technology and completing sign-in with a real Google identity remain manual checks.

The final `npm run verify:release` exited 0 using Node 26.3.0, Temurin 25.0.5.1 and the host’s Indian English locale. The default C locale had selected US date formats, and British English differed in punctuation. No date expectations were edited.

| Local gate | Observed |
| --- | --- |
| TypeScript, Biome and dependency boundaries | Zero errors or lint warnings, 682 checked files, 505 modules and 3,541 dependencies with zero violations |
| Design contract | 181 tokens and 928 classes |
| Vitest | 2,323 tests in 96 files |
| Firestore rules and real adapter | 60 rules tests in 6 files and 10 browser tests against Auth and Firestore emulators |
| Playwright | 385 app tests and 9 isolated speed tests, all passing, 306 reference images in total |
| Homepage | No axe WCAG 2.1 A or AA violations, clipping or horizontal overflow in the 24-view matrix |
| Estimated dashboard reads | 67 first, 25 repeat |

## Home sanctuary and receding bars · 1 January 2027

[Home](../living-art/HOME.md) · [Bars that step back](../personal-os/RELEASE-REPORT.md#bars-that-step-back) · [Browser checks](../../tests/e2e/sanctuary.spec.ts)

The change covers the signed-in Home, its widgets and the navigation bars. The signed-out page, schemas, rules, indexes, adapters, server and hosting policy are unchanged. A pixel comparison of all module references with the previous release found differences only where the bars are. The exceptions are the Journal year key and the Library ribbon, whose references predated a colour change already in the previous release.

Every stage of `verify:release` exited 0 on the released code with Node 26.3.0, Temurin 25 and the host’s Indian English locale. Independent stages ran side by side and the speed suite ran alone.

| Local gate | Observed |
| --- | --- |
| TypeScript, Biome and dependency boundaries | Zero errors and warnings, 692 checked files, 511 modules and 3,565 dependencies with zero violations |
| Design contract | 223 tokens and 991 classes |
| Vitest | 2,337 tests in 98 files |
| Firestore rules and real adapter | 60 rules tests in 6 files and 10 browser tests against the emulators |
| Playwright | 423 app tests and 9 isolated speed tests, 342 reference images, threshold still 0.0007 |
| Eager JavaScript | 154,653 gzip bytes against 160,000. Precache 103 entries, 3,392.72 KiB |
| Estimated dashboard reads | 67 first, 25 repeat |
| First press on Home | Tick a habit 27 ms, undo 10 ms |

Contrast was also measured on the painted pixels behind 5,128 lines of text on Home, full and empty, at three sizes, in four lights and both worlds. The lowest ratios were 4.59∶1 for ordinary and 8.64∶1 for large text. Scrolling held 60 frames a second in headless Chromium, also with the processor slowed four times.

Found and fixed on the way:

- A tap on the dock thread opened the dock and closed it again on touch screens. Focus calls the dock only from the keyboard now.
- The room actions were announced while hidden under the orb. They are inert until the dock, a mouse or the keyboard brings them out.
- The drifting light had grown as tall as the page and delayed the first press to 53–60 ms.
- A continuity test failed under load, on the previous release as well. The helper planted unstamped records while the app was running. It now leaves the app first.

Physical touch, safe areas, on-screen keyboards, battery use, assistive technology and signing in with a real Google account remain manual checks.

Merge `2ab623a` is live on [Firebase Hosting](https://trifena-life.web.app). `node tests/live.mjs` confirmed HTTP/2 200 with exact bytes and security headers for 25 routes and 23 assets, 404 for a missing chunk, and 403 `PERMISSION_DENIED` for four unauthenticated Firestore requests. Signed-out Chromium at 1440 × 900 and 390 × 844 reported no console errors, warnings, page errors, failed requests, CSP or axe violations and no overflow.

## Signed-in Home refinement · 1 January 2027

The starter layout puts Habits, Focus, 10-Second Check-In and Body first. A visit leaves saved preferences untouched. Scenes and manually rearranged layouts retain their order. The Home grid aligns the widget edges and entrances while preserving the different materials. The Horizon Bar and Living Dock have their own margins on Home, and keyboard focus scrolls clear of them. The other routes, server, adapters, rules, indexes and hosting configuration are unchanged.

Reviewed sparse and populated Home at 1440 × 900, 820 × 1180 and 390 × 844 in Morning, Golden hour, Evening and Night. The 48 combinations cover River valley and Open coast. Full-page images hide the fixed lower controls to expose the whole scroll. Separate viewport captures show the bars at the top, scrolling down and returning. A gull crossed the last word of a morning blessing on the Coast tablet view. The line now wraps before the gulls.

Across 4,502 visible text rectangles in the final sample, the lowest contrast against sampled background pixels was 4.69∶1 for ordinary type and 7.33∶1 for large type, rounded down. These measurements supplement axe on the painted backgrounds. Reviewed and updated 48 Home references among 342 browser baselines. The pixel difference threshold remains 0.0007.

| Release check | Observed |
| --- | --- |
| TypeScript, Biome, design contract and dependency boundaries | Passed, 693 files, 228 tokens, 992 classes, 512 modules and 3,569 dependencies with zero violations |
| Vitest and Firestore rules | 2,340 tests in 98 files and 60 rules tests in 6 files |
| Eager JavaScript | 154,657 gzip bytes against 160,000. Precache 103 entries, 3,393.58 KiB |
| Environment files | `.env.local` ignored and untracked. No environment file in `dist/client` |
| Playwright, including axe WCAG 2.1 AA | All 42 sanctuary tests passed. The five-worker run passed 427 of 428 app tests. The Notes folder rename test timed out waiting for Undo, then passed in isolation with its original assertions. |
| Isolated speed suite | 9 of 9 passed. Checking a habit took 26 ms, undo took 19 ms and the offline visit took 96 ms. |
| Estimated repeat Home reads in the sandbox | 27 for the regular account, 23 for two years of cached records at midmonth and 25 across New Year. All three are below 30. An immediate reload before lists were cached took 63 and 65 reads for the large fixtures, within the separate cold limit of 70. |

`npm run verify:release` exited 1 on the Notes timeout. The isolated rerun and `npm run test:speed` both exited 0. The release went live while the app suite was still running, following the request to deploy immediately.

The test changes outside Home address dates and asynchronous persistence. The Money keyboard example opens after rent has posted. Notes navigates to the sample year. The Travel test waits for the stored phase after the visible change. The large-account test uses a fixed date and matching offline rates so the fourteen-day Habits window fits the one-month budget. A separate New Year case checks Home with two months of habit rollups. No budget or visual threshold changed.

### Live Home release

Merge `8b3e7c1` was pushed to main and deployed by `npm run deploy:firebase` to [Firebase Hosting](https://trifena-life.web.app). The published HTML and service worker matched the verified build. All 211 current JavaScript and CSS assets matched byte for byte. Hosting retained 574 files from three previous releases. Firebase reported that the existing rules were already current.

The read-only production checks verified exact bytes and headers on 25 routes and 23 assets, HTTP 404 for a missing chunk and HTTP 403 on four anonymous Firestore probes. Chromium found zero console errors, warnings, page errors, failed requests, CSP violations, axe violations or horizontal overflows on the public entry page at 1440 × 900, 820 × 1180 and 390 × 844. The signed-in checks used local fixtures and emulators. Real Google sign-in, physical touch and safe areas, on-screen keyboards and screen readers remain manual checks.

## Phone use and arriving at Home · 1 January 2027

Every module and shell page was used with real touches in WebKit, the engine of an iPhone, and in Chromium. Most earlier phone tests pressed with a mouse in Chromium, which hides the faults below.

| Found | Now |
| --- | --- |
| Dock buttons did nothing in Safari. The press took the focus away, the dock left, and the click found nothing | The dock waits for the click. Under a finger it stands open in every room |
| A stale viewport after the keyboard closed left the dock inert | A keyboard counts only while a field has the focus |
| A blocked Google window led to a redirect that could not bring the account back | The window is prepared before the tap. The redirect runs only where it can complete |
| Signing in kept the old chapter, room or unknown address | It ends at the top of Home. Invitations and shared words survive |
| An incomplete local answer could show the introduction to someone who had finished it | Only the server can say that a person is new, and enabled modules count as finished |
| The service worker answered Firebase's own sign-in pages with the app | It leaves `/__/` alone |
| The save button lay under the keyboard in 10 of 12 forms | It stays in view at the lower edge of the sheet |
| Search opened without the cursor, and its window reached under the keyboard | One tap gives the cursor, the window ends above the keyboard, and it has a close button |
| Pressed buttons kept their hover colours, and small fields made Safari zoom | Hover needs a pointer that hovers. Fields are at least 16 px under a finger |
| Small targets on switches, Grace, tags, the thread, care and library names | At least 42 px measured, except the columns of a week or month |
| Picked choices were crossed out, scene labels broke in two, day headings left a gap, and the Forge remove button had a line to itself | Corrected |

| Check | Result |
| --- | --- |
| `npm run verify` and the bundle audit | Exit 0. 2,346 tests in 99 files. Eager JavaScript 155,371 gzip bytes against 160,000 |
| Firestore rules | Exit 0. Rules unchanged |
| App against the emulators | 12 of 12, including the Google window, signing out, signing in again and an invitation after the session ran out |
| Playwright with axe | 462 of 464 in the full run. Both others were one faulty selector in the new habits test. Corrected, the phone suite passed 36 of 36 in both engines |
| Speed | 9 of 9 alone. A habit tick answers in 22 ms |

The stages ran one by one and not as a single `npm run verify:release`. In a first run beside the browser suite, the circle of 50 exceeded its read budget, 50.9 against 12. It passed alone and in the complete emulator run that followed. After the full browser run, only the signed-out reload in `runtime.ts` changed, which the emulator suite covers. Six phone images of sheets were reviewed and recorded again. No threshold changed.

Not verified: a physical phone, its keyboard and a real Google account. Day cells in the week and month views are narrower than 44 px because seven columns have to fit.

Merge `b19ded0` was pushed to main and deployed to [Firebase Hosting](https://trifena-life.web.app). `tests/live.mjs` exited 0. Chromium showed no console, page, network, CSP or axe finding at 1440 × 900 and 390 × 844. WebKit at 390, 820 and 1440 showed no page or CSP error. It prints a notice about cross-origin isolation, which the Google window needs to be off, and one request was cancelled when the check moved on to the next page. In both engines one press opened Google's own sign-in window.

## Subtle art and liquid glass · 1 January 2027

Presentation only. The server, adapters, rules, indexes, schemas and routes are unchanged, and no new reads were added.

- **Habits on Home.** A ring of the day, what comes next, glass stones that fill by amount in a current that follows the day, and the last seven days under each. Holding a stone rests it, and Grace stays as the named control.
- **Drawings.** 24 original two-ink drawings in one offline sheet, one for each room heading, others in the empty rooms and on Home tiles, and three tailpieces.
- **Containers.** Every room sheet and pane takes its material from the liquid glass tokens. Fields, menus and dialogs stay opaque.
- **Settings.** Five sections with icons and notes, four named groups under Appearance, a live sample that shows the chosen land and hour, and the ways to export side by side.

Contrast was measured on the painted pixels in 400 page views: 25 pages, both worlds, four lights, desktop and phone, up to 2,600 px down. Found and fixed: the Money figures on the coast at 3.70:1 and today's numeral in Travel at 2.90:1. `tests/e2e/painted.spec.ts` keeps 16 combinations over seven pages. It covers what is in the window and skips words that a bar covers.


| Release check | Observed |
| --- | --- |
| TypeScript, Biome, design contract, dependency boundaries | Passed. 699 files, 246 tokens, 1,011 classes, 513 modules and 3,580 dependencies |
| Vitest, Firestore rules, emulated app | 2,346, 60 and 12 passed |
| Eager JavaScript | 155,702 gzip bytes against 160,000 |
| Playwright, desktop and phone projects, with axe WCAG 2.1 AA | 479 of 480 passed. The studio image at 390 light differed by 287 pixels, its title one pixel higher under load. It then passed 6 of 6 repeats with the same image and threshold |
| Speed | 9 of 9 passed |

The parts of `verify:release` ran separately to keep them from slowing each other. 280 reference images were regenerated. Contact sheets of the Home, phone night, tablet day and desktop day sets were looked at, not every image at full size. Real Google sign-in, physical phones and screen readers were not checked.

### Live release

Merge `c7f2282` is on [Firebase Hosting](https://trifena-life.web.app). `node tests/live.mjs` exited 0: exact bytes and headers on 25 routes and 28 assets, 404 for a missing chunk, 403 on four anonymous Firestore requests. The signed-out page at 1440 × 900 and 390 × 844 had no console errors, warnings, failed requests, CSP or axe violations and no overflow. The signed-in rooms were checked locally, not in production.

## Edges without curtains · 1 January 2027

Presentation only. The bands across the window behind the Horizon Bar and the dock are gone, on Home and in every room, and so is the fade under the quick thought in Notes on a phone. The bars carry their own contrast: glass at about 99 %, a hairline rim and a close shadow (`--bar-glass`, `--bar-edge`). The room at the end of each page and the scroll padding for the keyboard are unchanged. `tests/e2e/sanctuary.spec.ts` now fails on any painted band across the window and on any live blur.

| Release check | Observed |
| --- | --- |
| Types, Biome, design contract, dependency boundaries, build, bundle budget | Passed |
| Vitest and Firestore rules | 2,345 and 60 passed |
| App against the emulators | 11 of 12, then 12 of 12. Once the rules refused an automatic Goals write at revision 3. The test passed 6 of 6 repeats. Cause not found, data code unchanged |
| Playwright with axe, desktop and phone projects | 480 of 480 |
| Speed | 9 of 9 |

The parts of `verify:release` ran separately. Home was looked at in four lights on desktop and three on a phone, at the top, midway and at the end. A pixel comparison of the regenerated reference images found changes at the bars, and a few rows at the corners of note cards. Physical phones were not checked.

Commit `c235484` is live on [Firebase Hosting](https://trifena-life.web.app). `node tests/live.mjs` exited 0: exact bytes and headers on 25 routes and 28 assets, and no console, page, network, CSP or axe finding on the signed-out page at 1440 × 900 and 390 × 844. The signed-in rooms were checked locally, not in production.

## Three worlds and a love letter · 1 January 2027

Presentation only. Routes, adapters, rules and indexes are unchanged and no new reads were added. The one schema change lets `artWorld` also hold `letter`.

- **Love letter.** A third world, and the first one for signed-out visitors and new accounts. An account that saved River or Coast keeps it.
- **A print for every hour.** River and Coast had a day and a night print under a film of colour. Each world now has four prints in two shapes, 24 files, made in code from the masters in `art/`.
- **Palettes.** Sky, glass, ink and water are set for each world and hour from its print. First setup suggests plum, sage or slate to suit the place.
- **Loading.** No full print is precached. The next one is decoded before the page turns, for at most 700 ms. The worker keeps the four hours of the chosen world.

Found and fixed on the way: the night surfaces of the new world would have printed the page for the doctor on dark blue, words on the cover lost their mist at some widths, *Grace* and the initial in Settings were too weak in plum and slate, and the switcher on the cover was up to 15 px wider than its glass at 320, 390 and 768 px.

| Release check | Observed |
| --- | --- |
| Types, Biome, design contract, dependency boundaries, build | Passed. 252 tokens, 1,012 classes, 515 modules and 3,588 dependencies |
| Vitest, Firestore rules, emulated app | 2,396, 60 and 12 passed |
| Eager JavaScript | 156,447 gzip bytes against 160,000 |
| Playwright with axe, desktop and phone projects | 505 of 506. The studio picture at 390 light had been recorded on a busy machine with its title one pixel off. Recorded again alone, it passed 6 of 6 with the same threshold |
| Contrast on painted pixels | 39 of 39, in three worlds and four hours, over rooms and the cover at 1440, 1100, 820, 390 and 320 px |
| The switcher on the cover | No overflow, overlap or button under 44 px at 31 widths from 320 to 1024 px in each world |
| Speed | 9 of 9 |

The parts of `verify:release` ran separately. No threshold changed. 342 reference images were recorded again and 12 added. Contact sheets were looked at, not every image at full size. The comparison forgives small differences of colour, so pictures of dark pages had stayed green after the app turned violet. All were therefore recorded again with `--update-snapshots=all`.

Known: the folder rename test in `notes.spec.ts` can miss its Undo message when the machine is busy, because saving 133 notes then takes longer than the message stays. It passed alone and in the full run. Physical phones and real Google sign-in were not checked.

### The words stay while the picture turns

Looking at the first live release showed that the words, the sign-in button and the switcher vanished for about 0.8 s at every change of world or hour. The release before had the same fault. `welcome.spec.ts` runs with reduced motion, so no test could see it. They now have layers of their own while the landscape turns, and a test with motion switched on checks it. Ten changes were filmed at the top of the page and halfway down: no blank frame, words and controls in every one.

After this change: 2,396 unit tests, the bundle at 156,442 bytes, the cover, design, sanctuary, phone, atmosphere and contrast suites, 12 emulator tests and 9 speed tests passed. Only the cover's stylesheet changed, so the module suites and the rules were not run again.

### Live release

Commit `b97702a` is on [Firebase Hosting](https://trifena-life.web.app). `node tests/live.mjs` exited 0: exact bytes and headers on 25 routes and 49 assets, 404 for a missing chunk, 403 on four anonymous Firestore requests, and no console, page, network, CSP or axe finding at 1440 × 900 and 390 × 844. All three worlds were then opened in all four hours on the live cover, in Chromium on desktop and phone and in WebKit on a phone. Each visit began in the Love letter, and none had a console error or failed request. The old addresses `/art/day.webp`, `/art/night.webp` and `/art/coast-day.webp` lead to the new prints. The signed-in rooms were checked locally, not in production.

## Studio and Settings in order · 1 January 2027

Presentation only. Preferences, saving, rules, routes and reads are unchanged.

**What was wrong.** In Safari every list of answers stood in one narrow column at the far left, and *Golden hour* broke into an oval. Each question was a grid `fieldset` with a floated `legend`. Chromium gives that legend a cell, WebKit does not, so the answers fell into the column meant for the name. The studio was 2,304 px tall in WebKit and 1,386 px in Chromium. Reference images come from Chromium only, so nothing failed.

- **Parts.** `Group`, `Choice` and `Options` in `src/design-system/Setting.tsx` carry the studio and every section of Settings. No legend takes part in a layout.
- **Studio.** World & Light, Surface & Spacing, Motion & Navigation. With default settings it fits without scrolling at 1440 × 900 and 820 × 1180. A phone scrolls. *Done* stays at the foot on all three.
- **Settings.** One pane, heading and control width throughout. The AI key panel is no longer folded away, and its switch is still off. Signing out and emptying Trash stand on panes of their own with the button opposite the words.
- **Words.** *Steps back while you work* is now *Steps back* with a line below. The three ways to restore are *Add missing*, *Keep newer* and *Prefer file*, each with its explanation.

| Release check | Observed |
| --- | --- |
| Types, Biome, design contract, dependency boundaries, build | Passed. 252 tokens, 1,017 classes |
| Vitest and Firestore rules | 2,396 passed, and the rules suite exited 0 |
| Eager JavaScript | 156,440 gzip bytes against 160,000 |
| Playwright with axe, desktop and phone projects | 507 of 509 on the final build. The studio at 390 light had been recorded on a busy machine with its title one pixel off. Recorded again alone, the six studio pictures passed 24 of 24 with the same threshold. *Daily workflows 1440 light* could not press the space switcher once. It passed in the run before and 4 of 4 repeats. Cause not found |
| App against the emulators and speed | 12 of 12 and 9 of 9, before the last change to the size of the pictures in the studio |

The parts of `verify:release` ran separately. 36 reference images changed, all of the studio or Settings. Both were looked at in Chromium and WebKit at three sizes, in Morning and Night, and the studio also in Golden hour and Evening. A new test in `phone.spec.ts` runs in both engines at five widths from 320 to 1440 px with enlarged text. It found *Golden hour* spilling at 320 px, which is fixed. Physical phones and real Google sign-in were not checked.

Commit `fe40941` is live on [Firebase Hosting](https://trifena-life.web.app). `node tests/live.mjs` exited 0: exact bytes and headers on 25 routes and 49 assets, 404 for a missing chunk and 403 on four anonymous Firestore requests. The signed-out page had no errors in Chromium, with axe, or in WebKit at 1440 × 900 and 390 × 844. The signed-in rooms were checked locally, not in production.

## Romance and the water garden · 1 January 2027

Love letter retains its saved identity. The cover and Home now lead down from a wisteria jetty to lilies, a lantern, a paper boat and swans. The new prints use [the original studies and prompts](../living-art/CANVAS.md). An edition query separates the new horizons from the worker's previous cached images. The bank is one self-hosted WebP per selected hour, 159,684–178,234 bytes, outside the precache.

Reviewed the full pages and the top, middle and end in Chromium at 1440 × 900, 820 × 1180 and 390 × 844 across all four hours, on the public page and a seeded Home. Checked painted contrast at five scroll positions in these views. The first review caught cropped swans and weak ink on the phone footer and Home. The phone ribbon now runs vertically along the edge so it leaves the first column of checkboxes clear. Reviewed the other affected rooms in contact sheets. 314 reference images changed. Thresholds stayed fixed.

`npm run verify:release` passed on Node 22.24.0 with Java 25, en_IN.UTF-8 and E2E_WORKERS=3. 2,397 unit, 60 rules, 12 emulator, 509 browser and 9 speed tests passed. Eager JavaScript measured 156,597 gzip bytes. The Insights tests use the cached rates fixture, except the test explicitly checking outbound requests. Earlier runs hit a live rates fetch, date locale differences, the ribbon overlap and timing failures under higher concurrency. No production data or rules changed. Physical frame pacing, screen reader use and signed-in production accounts remain unverified.

Firebase Hosting published the first checkpoint on main at `06d0268`. The production check matched 25 routes and 53 assets. Both Chromium viewports reported zero console, page, network, CSP, axe or overflow errors.

## Folk paintings, the dashboard and Settings · 1 January 2027

[All three worlds](../living-art/CANVAS.md#the-artistic-style) now have stylized figures, separate dawn and moon studies, and an independent closing scene. The 36 prints stay out of the precache. The largest files are 284,572 bytes wide, 186,236 bytes upright and 179,566 bytes for a closing scene. The picker uses one 111,132-byte sheet. Home reserves the print for the opening and the end, with ink drawings in measured gaps and borders in the margins. No artwork adds a scroll listener. The Settings preview scrolls with its controls. The Forge sample retains its independent sticky behaviour from main.

Reviewed 72 full pages and 216 top, middle and bottom views in Chromium across the public page and seeded Home, three worlds, four hours and three windows (1440 × 900, 820 × 1180, 390 × 844). Measured text against the rendered backgrounds at five scroll positions. Corrected the Love letter crop, the Keepsakes contrast and a River evening link at 1100 px. Reviewed Settings at the three widths and checked enlarged type through 320 px in Chromium and WebKit. Refreshed 348 intentional image changes with unchanged comparison thresholds.

The complete `npm run verify:release` passed on Node 22.24.0, Java 25, en_IN.UTF-8 and three browser workers after integrating `6e18586`. All 2,397 unit tests, 60 rules tests, 12 emulator tests, 512 browser tests and 9 speed checks passed. Eager JavaScript measured 156,540 gzip bytes.

A 150-frame scroll of seeded Home in headless Chromium averaged 59.4, 58.7 and 57.7 fps for desktop, tablet and phone respectively. Median intervals were 17 ms, with 95th percentiles of 29, 33 and 32 ms. Physical device frame pacing and battery use remain unmeasured.

## Three styles and the new studio · 1 January 2027

People choose Natural, Artistic or Painting. Natural and River valley are the default, and an account that already stored a place keeps it. Each style has its own horizons, closing scenes, swans and book, and sets the colours, texture and frames of the whole application. [The feel of a style](../living-art/ART.md#the-feel-of-a-style) describes the parts, and [the prompts](../living-art/CANVAS.md#the-closing-scenes) are kept with the masters.

The studio and Settings → Appearance share one component: a live page in small beside one subject at a time. Colours, texture and frames can each be taken from another style. Every subject can be set back.

| Release check | Observed |
| --- | --- |
| Types, Biome, design contract, dependency boundaries, build | Passed. 274 tokens, 1,036 classes |
| Vitest, Firestore rules | 2,398 and 60 passed |
| Eager JavaScript | 157,313 gzip bytes against 160,000 |
| App against the emulators | 12 of 12 when run alone. Two had failed earlier beside other suites |
| Playwright with axe, desktop and phone projects | 596 of 598 on the final build. The two were the 820 px covers, recorded before the picker changed. Compared, recorded again and passed |
| Speed | 9 of 9 |

The parts of `verify:release` ran separately. Contrast was measured against the painted pixels in all nine pairs of style and place, four hours, desktop and phone. It found the kicker of the next habit after dark and a cover picker that was cut off. The picker was then measured at 25 widths from 320 to 1920 px, and a test keeps eleven of them. The bundle check caught the painted swans and book in the precache, and they now load on demand.

Reference images were reviewed as contact sheets, not one by one at full size. Frame rate on real devices, and signed-in rooms in production, were not measured.

## The land in the middle · 1 January 2027

Between the sky and the closing scene every page was a flat tone. Nine [middle landscapes](../living-art/ART.md), each in four lights, now run on behind Home, the rooms and the front page. They stay out of the precache, weigh at most 179,876 bytes each and can be switched off under Scenery.

| Check | Observed |
| --- | --- |
| Types, Biome, design contract, dependency boundaries, build, bundle | Passed. 279 tokens, 1,037 classes, 157,317 gzip bytes of eager JavaScript |
| Vitest, Firestore rules, emulators, speed | 2,398 passed, the rules suite exited 0, 12 of 12, 9 of 9 |
| Contrast on the painted pixels | 117 combinations, now at four more places down Home and two more down the front page. Four fell short at the left edge of Last seven days (4.25 of 4.5). The mist there was widened and the four passed |
| The other browser tests | 479 of 481. Both failures are described below |

*Wander inside* could not be pressed on a phone, because the mist behind the next section lay over it. It lets presses through now, the test passes, and every link and button on the front page was reached at five sizes. *Places: folders with levels* failed in two full runs and passed in every run with fewer tests beside it. The notice with Undo leaves after six seconds, and the test first waits for 133 saves. That test was not changed.

The browser suites were run again on the build that was released. Contrast passed 117 of 117 and speed 9 of 9. The other browser tests passed 478 of 481, *Places* among them. The three that failed were two timeouts in `habits.spec.ts` and 279 pixels of text smoothing in the studio at 390, with eight browsers running at once. Each then passed twice in about five seconds, with no reference image changed.

## Releases, lighter layers and a quicker first page · 2 January 2027

“Importing a module script failed” is repaired at its causes, pages open from the device without asking the network first, and the scenery needs a third of the memory on a phone. [How it works now](../11-local-first-and-performance.md#releases) lists the causes and the measurements.

| Check | Observed |
| --- | --- |
| `npm run verify:release` | Exit 0 in one run on Node 26.3, Java 25, en_IN.UTF-8 and four browser workers. 2,410 unit, 60 rules, 12 emulator, 610 browser and 9 speed tests passed. 155,164 gzip bytes of eager JavaScript |
| Added after that run | One test for pages from before 31 December, in `release.spec.ts`. That file passed 28 of 28, each test twice in Chromium and WebKit |
| From the live release to this one, its files gone | Chromium and WebKit, an open tab and the next visit. The open tab was repeated 44 times in WebKit and moved on by itself each time |
| Reference images | None changed |

The first version of the repair failed in a few of these WebKit runs. The live release had counted an ordinary reload as missing code and used up its one automatic reload. The worker now moves an older page along whatever happened before. In 2 of 24 runs the live release itself showed “Couldn’t open” for a moment, before any update. The new release does not, and `release.spec.ts` checks that in both engines.

Commit `d5819e5` is live on [Firebase Hosting](https://trifena-life.web.app). `node tests/live.mjs` exited 0 on 25 routes and 180 assets. All 211 files of the release before it still answer, and five releases travel along. Sixteen signed-out visits had no console, page or network error, and the page opened without a connection in both engines.

| Live, signed out, no throttling, one connection | First visit, LCP | Repeat visits, LCP |
| --- | --- | --- |
| Chromium, desktop and phone | 572 and 836 ms | 140–156 and 56–68 ms |
| WebKit, desktop and phone | 587 and 676 ms | 72–148 and 80–96 ms |

Not verified: physical phones, real Google sign-in, and signed-in rooms in production.

## Tips that open when asked · 2 January 2027

A lantern stands beside what can be explained, in all sixteen modules and the parts around them. [The guide](../12-guide.md) describes how it works and what it may promise.

| Check | Observed |
| --- | --- |
| Types, Biome, design contract, dependency boundaries, build, bundle | Passed. 279 tokens, 1,048 classes, 155,293 gzip bytes of eager JavaScript against 160,000 |
| Vitest, Firestore rules, emulators | 2,426, 60 and 12 of 12 passed. The rules were not changed |
| Browser tests, desktop, phone and WebKit | 633 of 634 in the last full run. The one that failed is described below |
| Speed, run alone on the same build | 9 of 9. Everyday actions answered in 8 to 29 ms |
| Tips in every art, world and light, desktop and phone | No word below AA on the painted pixels, nothing found by axe |
| Reads | The same as before. A room costs 8.1 on a second visit and Home 28, in circles of 2, 10 and 50 |

`verify:release` did not end with 0 in one run. Its last run stopped at *Places: folders with levels*, the test named twice above: Undo leaves after six seconds, and the test first waited for 133 saves. It now undoes at once, renames again and then waits for the saves. It passed 8 of 8 with four browsers at work. No file of the app changed after that run.

What the work brought up:

- **Privacy lines.** Each was read against `firestore.rules`. Four in the first draft promised too much, among them that the person a wish is for never learns who took care of it. They can, from the day the giver chose. Tests hold the corrected lines.
- **A reload nobody asked for.** If a release came while a page was fetching rooms ahead of time, a missing part could reload a page in use. The tips would have made that likelier. `fetchAhead` now leaves the page alone, and a test forces the case in both engines. It fails without the repair.
- **Read budget of Home.** In the first week of a month Home also reads the month before. The sample account then costs 71 reads on its first visit of a day, one more than the budget in `quota.spec.ts`. The released version costs the same. That test now runs on a fixed day like the two beside it, and its limit is unchanged.
- **Emulator suite.** With four browsers beside the emulators, lists were asked for twice, in the released version as often as in this one. The suite now has its own setting, two at a time.

112 reference images were recorded again. The headings moved for the lantern. The rest of the difference is the landscape of 1 January, which was too pale to fail the older images.

Not verified: physical phones, a screen reader used by a person, and signed-in rooms in production.

Commit `4ee4a85` is live on [Firebase Hosting](https://trifena-life.web.app). `node tests/live.mjs` exited 0 on 25 routes and 180 assets. 972 files of five earlier releases travel along. The page that is served names the same entry as the build that was checked, and all 17 files with tips answer. Signed out, four addresses were opened in Chromium and WebKit at 1440 and 390, without a console, page or network error.
