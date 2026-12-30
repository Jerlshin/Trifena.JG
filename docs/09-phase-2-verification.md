# 09 · Phase 2 review

The candidate targets Firebase Hosting for `trifena-life` on Spark. The live site is unchanged. [The architecture plan](08-master-elevation-and-phase-2-plan.md) precedes implementation. The local Hono server serves the built PWA and supplies a sandbox flag for browser tests. Production uses Firebase Auth and Firestore directly.

## Reproduce the checks

Use Node 22 or newer, Playwright Chromium, the existing ignored Firebase web configuration and Java 25 on PATH. This run used Node 26.3, the pinned Firebase CLI and a workspace-local Temurin 25 runtime. On this Mac the runtime can be selected for the command alone.

```sh
PATH="$PWD/.firebase/java25/Contents/Home/bin:$PATH" npm run verify:release
```

With a system Java 25 installation, run `npm run verify:release`. The rules runner starts and stops the emulator under `demo-trifena`. It tests explicit denials, so permission-denied messages from those assertions are expected. To inspect the built app without a Google session, run `TRIFENA_FORCE_LOCAL_SANDBOX=true HOST=127.0.0.1 PORT=4173 npm start` and open [the sandbox](http://127.0.0.1:4173). The sandbox shares browser storage across tabs for testing. Its local accounts are unsuitable for storing private records on a shared device.

| Gate | Evidence |
| --- | --- |
| Strict TypeScript | Client, shared code, tests, configs and server pass |
| Biome and dependency-cruiser | 0 errors and warnings, 84 modules and 297 dependency edges checked |
| Vitest | 39 passed across 10 files, including full personal record round trips, disabled data, legacy checksums, tombstones, permissions and conflict copies |
| Firestore | 14 passed against the emulator, covering anonymous and signed-out users, strangers, owner, viewer, editor, summaries, item limits, stale and expired invites, revocation, revision checks, denied future ledgers and operation budgets |
| Playwright | 13 passed with no retries, zero axe violations and zero observed CSP violations in the Chromium sandbox across 1440×900, 820×1180 and 390×844 in both light and dark |
| Build | Vite PWA in `dist/client`, Hono in `dist/server`, Hosting target verified against the built entry and `.firebaserc` |

[Daily journeys](../tests/e2e/phase2.spec.ts) scan onboarding, plugin switches, connection management, the open space switcher and quick capture, habits and graphs, task board, note editor and backup. The tests use axe tags for WCAG 2.0 and 2.1 A and AA, check viewport overflow and capture script errors and CSP violations. [Continuity checks](../tests/e2e/continuity.spec.ts) cover installation with no plugins, two sandbox accounts and two concurrent offline edits. The header test compares the server CSP and COOP with Hosting. These checks do not certify accessibility on real devices or exercise production Google sign-in.

## Firestore budget

[Emulator measurements](../tests/rules/access.test.ts) replay the repository operations against seeded documents. Reads count returned documents, at least one per query, and transaction reads. Writes count committed documents. These are application operation counts. Security-rule lookups, network retries, later listener changes, reconnects and index billing can add costs.

| Personal fixture | Reads | Writes |
| --- | ---: | ---: |
| Returning dashboard, three active modules | 23 | 0 |
| One private habit toggle with current rollup loaded | 0 | 2 |
| Year of personal history opened from Habits | 12 | 0 |
| One settled note edit with unchanged base revision | 1 | 1 |

The dashboard fixture includes two profile and preference reads, eight configs, two empty relationship queries, five active habits, three tasks due today, one pinned note, one month and one empty cheer query. The fourteen-day strip can span an extra month. Another person's pulse adds a scoped summary query. A shared check-in adds a third write for a sanitized daily summary. Circle comparison reads bounded daily summary queries for fourteen local dates. More pages, manual summary publication, archive operations and historical imports scale with the data selected. The year chart reads monthly documents and never scans raw check-ins.

For illustration, one such open, ten private toggles, one year view and five settled edits total 40 reads, 25 writes and zero hard deletes. Actual project use needs monitoring against 50,000 reads, 20,000 writes and 20,000 deletes per day, 1 GiB stored and 10 GiB monthly transfer. Client limits and these fixtures cannot guarantee a project-wide ceiling.

## Production JavaScript

[Bundle audit](../tests/bundle.mjs) sums gzip bytes for individual JavaScript files. Entry means script and module preload references from HTML. Firebase loads dynamically at startup when configured. Workspace and UI assets are additional signed-in costs. Plugin totals group their dedicated chunks, including nested lazy chunks, with shared helpers listed separately.

| Group | Gzip bytes |
| --- | ---: |
| HTML entry, vendor, TanStack, common and worker registration | 133,689 |
| Firebase core and Auth | 53,597 |
| Firestore SDK | 84,598 |
| Firestore adapter | 2,826 |
| Signed-in workspace | 95,284 |
| UI primitives | 27,768 |
| Command palette | 2,568 |
| Connections including local QR | 9,016 |
| Link graph, Related, Sharing | 330 + 318 + 1,733 |
| Habits including 2,888 for Graphs | 11,387 |
| Tasks | 3,417 |
| Notes including 2,562 for Editor | 4,906 |

The entry budget is 180,000 gzip bytes. Service worker installation also downloads common split assets. No dedicated plugin JavaScript is in the HTML preload set or install precache. A plugin or nested tool must have been opened online before its code is available offline.

## Data and consent decisions

- Connections are explicit, directional grants. A new membership has a new approval ID. A previous grant cannot reactivate just because someone rejoins. Invite expiry is checked against server time. Expiration denies redemption and does not rely on scheduled deletion. Device cooldowns complement denied list queries. There is no trusted IP rate limiter.
- Personal raw records require both a grant and explicit sharing. The role, module and item limits apply together. Each person keeps their habit logs, notes and rollups under their own account. Circle definitions and contributions remain with the circle after someone leaves. A circle habit copy excludes previous logs.
- Opted-in habit check-ins publish numeric summaries. Task and note counts are published explicitly by the owner. Viewers with summary access receive separate count documents. The search index contains only enabled records in the current loaded pages.
- Notes use a lazy Markdown editor with safe React rendering. The editor retains pending drafts in the current tab and checks revisions when reconnecting. Keep the tab open until it confirms the save. Offline drafts cannot be guaranteed after force-closing the browser.
- JSON v2 supports the same account, including disabled plugins and v1 entries. Verify the checksum and preview changes before importing. The file is plaintext. Circle metadata, grants, shared history and projections are preserved in a private historical archive. Owned circles include their records and comments. A member's archive does not copy other owners' collections. Restore cannot reactivate permissions or recreate a live circle. Replace updates matching IDs and preserves unrelated data.

## Phase 3 kickoff checklist

- [ ] Review the branch locally and authorize any rollout separately. Publish Firestore rules and indexes before using new routes against production.
- [ ] After an approved rollout, verify Google sign-in, approval, downgrade and disconnect with two accounts. Check actual Spark usage, installed PWA behavior and a same-account backup drill.
- [ ] Confirm the first ledger fixtures cover integer minor units, explicit currency exponents, frozen FX, exact splits, reversals and immutable audit history.
- [ ] Exercise the analytics contracts with authorized date ranges, disabled modules, monthly totals and exclusions for private records. Keep future ledger paths denied until their own rules and tests are ready.
