# AGENTS.md — Trifena Engineering & Architecture Constitution

> Canonical project-local instructions for all AI coding agents (Antigravity, Claude Code, Codex) and human contributors working in `/Users/jerlshin/FieldOfInterest/PersonalWork/Trifena`. Extends `~/.arei/rules/AGENTS.md`.

---

## 1. Source of Truth & Phase Discipline

- Always consult `/docs/00` through `/docs/07` before introducing new schemas, routes, plugins, dependencies, or deployment configs.
- Respect the active delivery phase in [docs/07-roadmap-and-milestones.md](docs/07-roadmap-and-milestones.md). Do not prematurely scaffold future-phase plugins or paid infrastructure.
- Check `git status` and active branch before making commits. Never force-push or commit real secrets.

---

## 2. Non-Negotiable Architectural Invariants

### 2.1 Strict Plugin Isolation & Zero Bloat
- Every domain feature lives in `src/plugins/<pluginId>/` and exports a single typed `TrifenaPluginManifest` matching `src/core/plugins/types.ts` ([docs/03](docs/03-plugin-architecture-and-feature-catalog.md)).
- **Plugins MUST NEVER import from another plugin** (`src/plugins/A` importing `src/plugins/B` is forbidden and enforced via `dependency-cruiser`). Cross-module interactions happen strictly through Core Shell Registry Contracts (`analyticsProvider`, `linkableEntities`, `goalMetricProvider`).
- Every plugin route view and heavy dashboard widget MUST be code-split via `React.lazy`. Disabled plugins must render **0 UI elements**, attach **0 Firestore listeners**, and download **0 KB** of plugin chunks.
- Toggling a plugin OFF **never deletes underlying data**.

### 2.2 Repository Boundary (Database Portability)
- **Only `src/adapters/firestore/` may import `firebase/firestore` or `firebase/auth`.**
- UI components, hooks, and plugins talk exclusively to typed repository interfaces in `src/core/data/`.
- Keep `src/adapters/memory/` in sync for fast deterministic Vitest runs.

### 2.3 Financial Math & Timezone Integrity (Zero Floating Point & Zero UTC Date Drift!)
- **NEVER use JavaScript floating-point numbers (`number` representing dollars/euros like `12.34`) for currency math or storage, and NEVER hardcode `/ 100`.**
- Store every monetary amount as an integer `minorUnits` paired with ISO-4217 `currency` and an explicit ISO-4217 currency minor-unit exponent map (`0`, `2`, or `3` decimals) formatted via `Intl.NumberFormat` using pure helpers in `shared/money/`.
- **Timezone-safe local dates:** Key all daily habit logs, check-ins, and transaction dates by a plain user-local calendar string (`YYYY-MM-DD`) plus each user's IANA timezone (`shared/dates/`)—NEVER UTC timestamps—so streaks and connected "Together Days" heatmaps never shift across midnight or timezone changes.
- Split allocations MUST use deterministic largest-remainder distribution so split shares always sum exactly to the parent transaction's `minorUnits`.
- Every financial transaction MUST store an immutable frozen `fxSnapshot` at entry time (`fxRateMicros` integer scaled by `1e6`, `fxDate`, `fxSource`). Never recalculate historical transactions retroactively when daily FX rates change.
- Financial transactions are **immutable** for amount/currency/creator once posted; edits requiring value changes use reversal/adjustment entries + append-only `auditLogs`.

### 2.4 Zero-Data-Loss Rules
- Every persisted document MUST include `schemaVersion: number`, `createdAt`, `updatedAt`, and `revision: number`.
- Default deletions MUST be **soft deletes** (`deletedAt`, `deletedBy`, `purgeAfter`) routed to the 30-day Trash bin—never destructive `deleteDoc` on user data.
- Long-form text saves (Notes, Journal) MUST check `baseRevision` and preserve concurrent offline edits as non-destructive Conflict Copies rather than silently overwriting.
- Every new plugin MUST implement `exportAdapter`, `importAdapter` (with idempotent dry-run), and `migrationHooks` before it is considered complete.

---

## 3. Security, Privacy & RBAC Guardrails

- **Deny-by-default** in `firebase/firestore.rules`. Never ship permissive `allow read, write: if request.auth != null;` catch-all rules.
- **No `summary_only` field leakage:** Summary projections MUST live in physically separate `/summaries/*` documents containing ONLY safe aggregate metrics (never private notes, titles, or raw amounts).
- **No invite enumeration:** Raw invite codes are NEVER stored in Firestore. Store only `/invites/{SHA256(normalizedCode)}`, strictly forbid `allow list` to non-creators, enforce two-step mutual approval before granting circle membership, and pass invite links via URL `#fragment` (never query strings).
- **Sign-out hygiene:** Signing out MUST clear local Firestore IndexedDB persistence (`clearIndexedDbPersistence`).
- **Mandatory Rules Verification:** Any edit to `firebase/firestore.rules` MUST pass the full 9-scenario `@firebase/rules-unit-testing` suite in the Firebase Local Emulator (`docs/04`, Section 5.3).

---

## 4. Free-Tier Quota & Zero-Cost Discipline

Target: **$0 extra/month** on Google Cloud Starter Tier (Cloud Run + Firebase Auth + Cloud Firestore Spark limits: 50k reads / 20k writes / 20k deletes/day, 1 GiB storage, 10 GiB/mo egress).

- **No unbounded queries:** Every collection query MUST include `.limit(N)` and cursor pagination (`startAfter`).
- **Use pre-computed `rollups`:** Dashboard trends, yearly heatmaps, and monthly finance summaries MUST read monthly/weekly rollup documents updated atomically inside `runTransaction`/`writeBatch`—never scan raw historical collections for charts.
- **Debounce high-frequency edits:** Text editors debounce writes by ≥ 1,500 ms; drag-and-drop writes once on drop.
- **FX & Scripture zero-cost discipline:**
  - Never assume a scheduled cron job on Starter Tier: fetch upstream FX rates (`api.frankfurter.dev` + `@fawazahmed0/currency-api`) **lazily** on the first request of each UTC calendar day when `/fxRates/{YYYY-MM-DD}` is absent, cache in Firestore, and fall back cleanly to the latest cached rate or manual override on failure.
  - Scripture plugin MUST NOT bundle, scrape, or fetch copyrighted Bible texts. Ship only the lightweight static 73-book/66-book canonical structural metadata (Book/Chapter/Verse counts) and let users enter their own verses, translation labels (e.g. `RSV-2CE`, `NABRE`, `ESV`, custom), and personal study reflections cleanly offline.

---

## 5. Hosting & runtime

Production uses Firebase Hosting on Spark. Keep the root `firebase.json` and `server/app.ts` security headers in sync. Use the hosting release command in section 8. The Hono runtime below supports local tests and an optional Cloud Run target. Do not provision a second production service.

### Optional Cloud Run runtime

- **Single Unified Service:** Deploy both static PWA (`dist/client`) and thin Hono server (`dist/server`) inside one Cloud Run service (`--max-instances=1`).
- **Runtime:** Pure JS/TS targeting **Node.js 22 / 24 LTS** (no native C++ addons / `node-gyp` dependencies that break `--no-build` direct upload).
- **Networking:** Always bind `0.0.0.0:${process.env.PORT ?? 8080}` and expose `GET /healthz`.
- **`.gcloudignore`:** Explicitly exclude `.env*`, `.git/`, `docs/`, `tests/`, `.firebase/`, while ensuring pre-built `dist/` IS uploaded.
- **Auth Domain Sync:** After every first deploy or `.cloud.run` subdomain change, verify the live domain is registered in Firebase Authentication → Authorized Domains.

---

## 6. UI/UX & Quality Gates

- All colors, spacing, radii, and elevation MUST reference semantic CSS custom properties (`docs/05`)—no hardcoded raw hex colors inside plugin components.
- All numeric metrics, dates, and currency amounts MUST use `font-variant-numeric: tabular-nums`.
- Never use punitive streak-shaming red UI or manipulative notification badges.
- Every UI milestone must pass:
  - TypeScript strict check (`tsc --noEmit`)
  - Biome lint/format + `dependency-cruiser` boundary check
  - Vitest unit suite
  - Firestore Emulator security + quota budget tests
  - Playwright checks across Desktop (`1440×900`), Tablet (`820×1180`), Mobile PWA (`390×844` + offline toggle), and `@axe-core` WCAG 2.1 AA checks in Light & Dark modes.

## 7. Design system constitution

Every screen runs on the system since Phase B. Read [the information architecture](docs/transformation/01-ia-audit-and-architecture.md), [visual decisions](docs/transformation/02-visual-identity-and-design-system.md) and [final verification](docs/transformation/FINAL-VERIFICATION.md) before changing a screen. These documents refine the visual direction in docs/05. The earlier rules for data, accessibility, security and cost still apply.

- Keep the audience visible. Mine, Shared profile and Us have distinct names, icons and scope colours. Never infer permission from a Scene, URL, client-side toggle or tint. Filter destinations, search, widgets and capture through the current session.
- Keep daily actions on Dashboard, history in The River, comparisons in elective Insights, consent in Connections and configuration in Manage modules or Settings. Preserve route IDs. Avoid introducing a second launcher.
- Import view primitives directly from `src/design-system`. There is no second way in: dependency rules reject forwarding files and direct use of the Radix switch, checkbox, select, menu and popover. Domain logic stays outside the system. Do not import core, adapters, app or plugins from the design system.
- Author tokens in `src/design-system/tokens.css`. Run `npm run tokens` and commit the regenerated contract together with the palette. Use `token(name)` when a variable is needed in TypeScript. Keep colour, type, spacing, radius, elevation, layers and motion semantic. Reserve inline styles for dynamic measurements, data geometry and token references.
- Keep stylesheet rules inside the design system. `src/styles/index.css` is imports only. Tailwind supplies its theme and reset, and no utility classes are generated, so a utility in a view does nothing. `npm run check:design` fails on any class the system does not draw, on utilities hidden in variables, on raw colour, layer, spacing, radius or motion values, and on one selector defined in two files. There is no exception list. Add a composition class in the file that owns it: `base`, `print`, `workspace`, `modules`, `records` (shared rows and fields), `life/<module>`, `home` (the signed-in Home and its widgets) or `places` (Connections, River, Rituals, Forge, Settings, Manage modules).
- Give each view a clear heading, focus order, natural phone layout, meaningful waiting, empty, denied and recovery states. Make all interaction possible with keyboard and touch. Preserve reduced motion, safe areas, numeric alignment, named controls and non-colour equivalents for graphs. Keep private content out of transitions between audiences.
- Read [the drawings and the glass](docs/living-art/ART.md) before adding art or a container. The prints of the worlds come from the masters in `art/` through `scripts/worlds/print.py`. Never edit a file in `public/art` by hand. Drawings come from `scripts/prints.mjs`, and `<Heading room>` and `<Empty motif>` place them. Sheets and panes come from the liquid glass tokens, so a card needs no background of its own. Words on glass must pass `tests/e2e/painted.spec.ts`.
- A style is more than its pictures. Give a new surface its texture, edge and lines from `--grain`, `--card-stock`, `--pane-round`, `--rim`, `--pane-edge` and `--fine-rule`, so it changes with the feel. [pigments.py](scripts/worlds/pigments.py) writes the colours of the bolder styles. Put a new appearance setting into one subject of `Studio.tsx`, which serves the sheet and Settings.
- Read [the guide](docs/12-guide.md) before you add a control that needs explaining, or change who can see something. A tip stands behind a lantern, `<Tip about="habits.rest" name="resting">`, and never opens by itself. Its words live in `src/core/guide/topics` or in the `guide.ts` of the module. What a tip says about privacy has to hold in `firebase/firestore.rules` and not only on the page. Import `Tip` from `@core/guide/Tip`; only the workspace and tests import `@core/guide/open`.
- Build settings from `Group`, `Choice` and `Options` in `src/design-system/Setting.tsx`. Never lay a `legend` out in a grid or flex row: Safari gives it no cell. Look at layout changes in WebKit as well, because the reference images come from Chromium only.
- Exercise new primitives in the dev-only `/design` workbench. Records opened from a list use `useOpenRecord` and `RecordFoot` from `src/core/ui/Record.tsx`. Text that saves while typing uses `SettledInput`, which waits 1,500 ms. Add seeded Playwright comparisons and WCAG 2.1 AA checks at all three target sizes in both modes. Review intentional image changes before updating and committing baselines. Never relax thresholds to pass a change.
- Run `npm run verify:release` before handoff. It includes Biome, the design contract, dependency rules, typecheck, unit tests, build, bundle budget, rules emulator, the app against the emulators and the browser suite. Rules and emulator suites need Java on the PATH. Record observed results and anything still awaiting human or hardware verification in the final verification document. Production release requires a separate authorized task.

### Personal OS

Read [the Personal OS report](docs/personal-os/RELEASE-REPORT.md) before editing the shell. It supersedes historical navigation diagrams.

- Keep the landscape continuous. Use the Horizon Bar for world, scope and system controls, the dock and Almanac for destinations, and the dial for actions. Give every gesture a named control and a keyboard path. Preserve focus when overlays close and make hidden controls inert.
- Read [Home](docs/living-art/HOME.md) before changing a widget. Every widget starts with `Crest` and takes its form from `data-form` in `home.css`. An empty room becomes a seed through `standingOf` and costs no read. Set `instrument` in the catalog only for a widget that is useful while empty.
- The bars follow `src/core/layout/chrome.ts`. Change a rule there together with `tests/unit/chrome.test.ts`. Keep the pin, *Always open*, the thread, the edge and the keyboard path working. Never move the page when a bar comes or goes.
- Register verbs from the loaded room with `useRoomVerbs`. Apply the same session permissions, module flags and availability as the visible controls. Do not import plugin components into the shell or register reads for a cue. Use `useDaylightSignal` only for local-day aggregates.
- Use `Sheet stowable` for resumable forms. Keep the Draft Shelf in memory inside the space and permission boundary. Hidden rooms must disconnect effects. Never expose titles or form contents in a shelf label. Keep long-form revision and recovery semantics in `useDraft`.
- Give reading surfaces stable ink. Model reflections with the selected print, rim and glaze tokens. Respect reduced motion, Lighter glass, Low-Battery Mode, safe areas and left-handed controls. The design check rejects retired navigation selectors and live blur.
- Include `tests/e2e/sanctuary.spec.ts`, `personal-os.spec.ts` and `atmosphere.spec.ts` alongside the design and places suites when reviewing baselines. Exercise keyboard, wheel, touch, changing space, disabling modules and restoring drafts.

## 8. Local-first constitution

Read [how it works and why](docs/11-local-first-and-performance.md) before changing data flow, loading or the service worker. How modules talk to the core and to each other is in [the build contracts](docs/modules-v3/06-build-contracts.md).

- **Screens never wait for the server.** Read with `useList`, `useRows` or `useItems`. Save with `put(repo, changes)`, or with `save`, `edit` and `update` from `useItems`, and close the form at once. Do not disable a button until a save returns, and do not refetch after one.
- Use `repo.write` only where other people depend on the answer: joining, approving, sealing, answers that open together, claims. Use `baseRevision` only for long text and restores.
- `Spaces` and `recordsOf(uid)` own the listeners. Never call the Firestore adapter or `repo.watch` from a view.
- Load views with `loadable` and `src/core/plugins/views.ts`, never with `React.lazy` or `Suspense`. Wrap a part that may fail in `SafeView`.
- Every wait at the start needs a limit and a visible way out. Nothing optional may hold up the first screen: circles, rates, search index, other modules.
- A change on screen must survive closing the page in the same instant. The outbox does this, so do not go around it.
- Save an open form with `edit` and a small change on the spot with `update`. `edit` never replaces words someone else wrote in the same field, also when that is only found out later. Do not go around it with `put`.
- Never read a month that lies ahead (`monthsIn` stops at this one), or a whole list for one measure (`listMetrics(context, only)`). A page that adds up another room's numbers listens to `index` and to `useNoted(repo)`.
- Animate only `transform` and `opacity`. No `backdrop-filter`. Never put something that moves inside a mask as tall as the page, and put what stands still before it in the document.
- Deploy with `npm run deploy:firebase`, which carries earlier files along. Never let the host answer a missing `/assets/` file with a page.
- Read [Releases](docs/11-local-first-and-performance.md#releases) before changing `src/worker`, `src/core/recovery` or `vite.parts.ts`. A page must not import from the entry or the workspace, or every release renames it. A page may reload by itself once, and never over an open sheet, a draft or unsaved words.
- Only `firestoreRuntime.ts` and `firebaseClient.ts` load for someone who is signed out. Keep `firebase/firestore` out of both.
- `npm run test:speed` must stay green. Do not raise its limits to pass a change.
