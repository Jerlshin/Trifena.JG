# Trifena Personal OS · 31 December 2026

[Production](https://trifena-life.web.app) · [Controls and shortcuts](../../README.md#finding-your-way)

## One sky, three instruments

The Horizon Bar holds the space switcher, sync state and system controls. The Living Dock takes its first rooms from the active Scene at the current breakpoint, then fills from pins and enabled rooms. The Almanac lists every available room, including installed Forge tools. The Radial Dial gets its verbs from the loaded view through `useRoomVerbs`. The same three buttons respond to touch, pointer, keyboard and assistive technology. Wheel steps, tracing, arrow keys and labelled controls move through the remaining actions.

The landscape extends behind the whole workspace. A reflected crop of the active print, a directional glaze and slim rims give the instruments depth. Text sits on stable ink and paper colours. Notes and Scripture share a book layout. Sanctuary sets aside the index and writing tools, and the Journal sets aside its calendar. Figures use tabular lining numerals. The cover, setup and workspace use the same art and light preferences.

## Bars that step back

Since 1 January 2027 the bars make room for the page. [`chrome.ts`](../../src/core/layout/chrome.ts) decides from a few plain events, and [its tests](../../tests/unit/chrome.test.ts) state the rules.

| Moment | Horizon Bar | Living Dock |
| --- | --- | --- |
| Top of Home | In view | Open |
| Arriving in a room | In view | A slim thread |
| Scrolling down | Leaves | Becomes the thread |
| Scrolling up | Returns | Stays a thread, and opens on Home when the page rests |
| Writing in a field | Leaves | Becomes the thread |
| Pointer at the edge | Returns at the top edge | Opens at the lower edge |
| Tap, swipe or keyboard | Corner button or **Alt+H** | Tap or pull the thread, Tab into it or press **Alt+L**. **Alt+A** opens the Almanac |

A finger has no edge to rest on, so a touch screen has its own column:

| Moment, with a finger | Living Dock |
| --- | --- |
| Arriving anywhere | Open, in every room |
| Scrolling down | Becomes the thread |
| The first move up | Open at once |
| Writing in a field | Becomes the thread, and is back 400 ms after the writing ends |
| A tap on the page | Stays |

Safari never focuses a button that is pressed. It takes the focus from the last one instead, between the press and the click. The dock must not read that as someone leaving, or it is gone before the click arrives. `tests/e2e/phone.spec.ts` presses every dock button in WebKit for this reason.

- **Pin** keeps the Horizon Bar in view. *Always open* in Atmosphere & Art Studio keeps the dock open. The default is adaptive.
- Bars move with `transform` and `opacity`. The page never shifts under someone's hands, and its end keeps enough room for the dock, the dial and the safe area.
- A hidden control is inert. Focus opens the dock, and Escape returns to where the person was.
- A press that lands in the first 240 ms after the pointer alone opened the dock counts for the thread, so nobody enters a room by accident. A pull on the thread opens the dock. A longer one goes on to the Almanac.

## Boundaries and fallbacks

- The Draft Shelf retains active views in React Activity and disconnects their effects while hidden. In-progress forms are local to the current tab and audience. A space, membership or scope change resets that boundary. Disabling a module removes its shortcut and hidden view. The existing device drafts, outbox, revision checks and conflict copies remain responsible for durable edits.
- The active room can send the shell a local day, a fraction and a Grace flag. These warm the landscape and mark progress without publishing personal text or opening another listener. Grace, Low-Battery Mode and reduced motion quiet the scene.
- Automatic Lighter glass applies on phones, data-saving connections and devices reporting at most four logical processors. It omits reflected prints and pointer motion. Low-Battery Mode takes priority. Motion uses transform and opacity. Safe areas, mirrored targets and the visual viewport keep controls within reach. A slider drag previews locally and saves on release.
- Circle ownership is checked against eligible modules before role permissions are applied. Body stays private. Circle spending uses the split editor. Personal expense capture uses the profile calendar day and requires both conversion rates where applicable. A new goal on the last day of the year opens without an invalid same-day deadline.
- No additional service, tracker, library, database migration or Firestore rule change. The new optional preferences travel with the v4 backup. The service worker and release carry-forward retain earlier chunk recovery.

## Verification

`npm run verify:release` exited 0 with Node 22.24.0, the Firestore emulator and Chromium. The visual matrix includes 1440 × 900, 820 × 1180 and 390 × 844, both light and dark, River valley and Open coast, with additional four-phase dashboard checks. Reviewed comparisons keep the existing 0.0007 maximum pixel difference ratio.

| Check | Result |
|---|---|
| TypeScript, Biome and design contract | Clean. 155 tokens and 378 classes |
| Dependency boundaries | 213 modules and 1,249 dependencies, no violations |
| Vitest and emulator | 229 unit tests and 27 rules tests passed. Denied writes in negative tests are expected. |
| Eager JavaScript | 149,235 gzip bytes against 160,000. The separately loaded Workspace chunk is 113,213 gzip bytes. |
| Split plugin JavaScript | 4,041 to 21,289 gzip bytes per module. No plugin entry or plugin precache. |
| Install precache | 55 entries, 2,437.11 KiB. Coast prints stay on demand. |
| App and speed | 97 app and 9 speed tests passed. 282 reviewed comparisons. Zero axe violations in the tested views. |
| Estimated reads | Dashboard 63 first and 27 repeat, within limits of 70 and 30. Habits 27, Money 12, Journal 7, Goals 27, Scripture 27 and Insights 34. |
| Simulated 350 ms server latency | Repeat dashboard 72.4, 72.2 and 75.5 ms. Already open rooms 10–15 ms. Actions 5–25 ms. |
| Recovery | Unreachable server 70.3 ms. Stalled storage 1,905.8 ms. Offline visit 73.9 ms. Both missing-chunk tests passed. |

The read meter counts documents returned by a seeded sandbox, with one read for an empty result. It estimates Firestore usage. Production billing depends on real use, cache state and the number of people sharing the project.

Run `npm run verify:release` for the local gate and `node tests/live.mjs` immediately after `npm run deploy:firebase` to compare the live release with the local build. Live probes require curl with HTTP/2 support and Playwright Chromium.

Automated axe checks cover detectable WCAG 2.1 A and AA violations. Physical-device frame pacing, OS keyboard and safe-area behaviour, screen reader usability and signed-in multi-account production sessions still require human verification.

## Live verification

[Release e95b86c](https://github.com/Jerlshin/Trifena.JG/commit/e95b86c) was published to [trifena-life.web.app](https://trifena-life.web.app) with `npm run deploy:firebase`. The build produced the verified HTML and service worker byte for byte. Firebase Hosting accepted 345 files. All 235 carry-forward files from the three previous releases were present and one entry script from each of those releases still loaded.

| Production probe | Observed result |
|---|---|
| HTTP/2 and file integrity | 200 and exact byte matches on 25 routes and 18 assets. A separate sweep matched all 92 current hashed files, including 51 plugin chunks. The sweeps overlap. |
| Headers and recovery | All six global security headers matched the root `firebase.json`, including CSP and COOP. HTML and worker revalidated, hashed entries were immutable and a missing chunk returned 404. |
| Unauthenticated Firestore REST | 403 PERMISSION_DENIED for a user, circle, invite and user collection request |
| Signed-out Chromium | Desktop 1440 × 900 light and phone 390 × 844 dark reached the sign-in screen with fonts in 2,121 and 1,202 ms respectively, one cold navigation each. Both the initial cover and Coast in Evening passed axe. Neither run produced console errors, warnings, page errors, network failures, CSP violations or horizontal overflow. |
