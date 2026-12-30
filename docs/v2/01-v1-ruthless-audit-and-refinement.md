# 01 — Trifena v1.0 Ruthless Audit & "Make It Feel Magical" Refinement Spec

> **Audited Baseline:** Commit `2914f30` on `main` (live at `https://trifena-life.web.app`).  
> **Scope:** Line-by-line product, UX, mobile ergonomics, visual craft, and architectural critique of the actual shipped v1.0 codebase (`src/`, `shared/`, `firebase/firestore.rules`, `docs/10-v1-verification.md`).

---

## 1. Executive Verdict: Strong Engineering Skeleton, Prototype-Feeling Daily Instrument

Trifena v1.0 is an unusually disciplined piece of engineering for a first release. Before criticizing a single pixel, it is worth naming what v1.0 genuinely **got right** — because v2 must protect these foundations fiercely:

- **Cryptographic & Security Integrity (`firebase/firestore.rules`):** Deny-by-default rules, atomic 3-way money ledger commits (`transactions` + `ledgerMonths` + `ledgerBalances`), server-clock-enforced Time Capsules, server-enforced blind-reveal Shared Questions (`answers` unreadable until your own answer exists), physically separate `summaries` documents, SHA-256 hashed invites, and personal-only hard locks on `money`, `journal`, and `analytics`.
- **Financial & Temporal Rigor (`shared/money/`, `shared/dates/`):** Exact `BigInt` integer minor-unit math across 32 currencies (`0`, `2`, and `3` decimals), inverted micro-rate storage preserving full precision on weak-to-strong pairs like `IDR → EUR`, deterministic largest-remainder split allocation, and plain `YYYY-MM-DD` local calendar dates immune to DST and UTC drift.
- **Statistical Honesty (`src/plugins/analytics/engine.ts`):** Spearman rank correlations with autocorrelation-adjusted effective sample size, Bonferroni multiple-testing correction, and Fisher-$z$ confidence intervals. Most consumer wellness apps fabricate fake correlations from 4 days of data; Trifena refuses to lie.
- **Zero-Cost Discipline & Bundle Hygiene:** `134 KB` gzipped core shell, `4.2–19.9 KB` lazy plugin chunks, `48` first-load / `18` repeat dashboard Firestore reads, AES-256-GCM encrypted backups (`PBKDF2` 600k iterations), and multi-tab `navigator.locks` draft safety.

**Now the ruthless truth:**  
If you actually live inside Trifena v1.0 every day across an iPhone, an iPad, and a laptop, **it still feels like 8 cleanly coded engineering demos bolted onto a shared CSS stylesheet — not an unforgettable, deeply woven Life-OS.**

Specifically, v1.0 suffers from five systemic weaknesses:
1. **Real Functional & Layout Bugs Hiding Behind Passing Tests:** Broken mobile bottom-bar pinning (duplicate `Plugins` tabs), a no-op `Weekdays` habit schedule, overdue tasks silently excluded from the Dashboard widget, `<Feed>` overflow buttons rendering *above* the sticky top bar, and offline mode wiping out circle spaces.
2. **Flat, Utilitarian Visual Craft ("Gray Pill Soup"):** Nearly every interactive control uses the exact same `.action` gray box (`src/styles/index.css:178–198`) and flat `.panel` card. Primary, secondary, tertiary, and destructive actions have poor visual separation, and `.stat strong` / `.hero` explicitly violate the design system by resetting `font-variant-numeric: normal`.
3. **High Real-World Capture Friction on Phone:** Logging a coffee expense, marking a habit Grace Day, or jotting a linked note takes too many taps, mode switches, and scroll chases. There is no unified human-language capture bar.
4. **Shallow Cross-Module Integration:** Modules barely know each other exist. `[[links]]` are case-sensitive exact matches with no inline popover; Journal and Goals don't even wire up `<Related />`; Money entries cannot be linked or tagged; Time Capsules don't announce themselves when unlocked; and `summary_only` sharing requires clicking a buried manual button every single day for Tasks, Notes, and Goals.
5. **Zero Granular Customization Inside Modules:** `settingsSchema` is `z.object({})` for all 8 plugins (`src/core/plugins/catalog.ts:212`), Bento widgets hardcode `config={{}}` (`src/core/canvas/BentoCanvas.tsx:417`), and the router has zero deep links beyond `/p/$pluginId` (`src/app/router.tsx:73`).

---

## 2. Shell, Navigation, Data-Flow & Craft Audit (Exact Code Findings)

| Severity | Finding & Exact Location | What Happens in Real Daily Use | Concrete Fix |
|---|---|---|---|
| **P0 Bug** | **Broken Mobile Bottom Bar** (`src/core/layout/AppShell.tsx:64–66, 266–312` vs `src/core/plugins/PluginManagerPage.tsx:41`) | `PluginManagerPage` lets users pin up to 4 tabs, yet `AppShell` hardcodes `Home` + `Settings` and calls `.slice(0, 2)`. Worse: on initial setup (`mobilePinnedTabs: ['dashboard']`), the bar renders **`[Home] [Plugins] [+] [Plugins] [Settings]`** — two identical `Plugins` buttons side by side! Pinning a 3rd or 4th plugin silently does nothing. | Upgrade bottom bar to `Home` + **2 user-pinned tabs** + central `+` + `More` drawer (holding all other enabled modules + Connections + Settings), **or** give users explicit control over all 4 slots (`Home` + 3 customizable slots + `More` in top-right/last slot). Auto-seed pinned tabs from the user's chosen Onboarding preset. |
| **P0 Bug** | **DOM Leak Above Top Header** (`src/core/connections/Spaces.tsx:229–249, 415`) | `<Feed>` is rendered *before* `{children(session)}` (which renders `<AppShell>`). Whenever any module exceeds 50 items, `<Feed>` renders raw `<button className="action">Load more Notes</button>` elements **above the sticky header** at the very top of the viewport. | Lift pagination state (`hasMore`, `loadMore(pluginId)`) into `Session` context and render pagination controls cleanly inside each module's list footer (or auto-load on intersection observer). |
| **P0 Bug** | **Offline Mode Erases Circles** (`src/core/connections/Spaces.tsx:107–128`) | `if (online) { ... }` guards pushing circles and grants into `spaces`. The moment a subway/flight drops connectivity, all circles vanish from the Space Switcher and the user is kicked back to `Mine · Private`, even though Firestore's `persistentLocalCache` has cached circle documents ready to read! | Keep known `memberships` and `grants` hydrated from IndexedDB cache when offline; mark remote-only actions (like creating invites or settling cross-user grants) as requiring connection while letting users read cached circles and queue offline circle edits cleanly. |
| **P0 Bug** | **No Deep-Linkable URLs or Tab State** (`src/app/router.tsx:53–77`) | Only `/`, `/plugins`, `/settings`, `/connections`, and `/p/$pluginId` exist. Opening a Note, Verse, Money tab, or Task detail never updates the URL. Browser Back exits the entire module instead of closing the item; refreshing resets to the default tab; partners cannot share a deep link to a circle note or split. | Expand routes to `/p/$pluginId`, `/p/$pluginId/$subView`, `/p/$pluginId/item/$itemId` with search params (`?space=...&scene=...&day=...`). Sync active tabs and focused items to URL state. |
| **P1 UX** | **Space Switcher Destroys Module Context** (`src/core/connections/Spaces.tsx:220–224`) | `select(path)` unconditionally runs `navigate('/')`. Checking your personal Money tab and switching to "Our Home · Circle" to check shared Splits throws you back to the Dashboard every single time. | Keep the current `/p/$pluginId` route when switching spaces if the target space permits access to that module; fall back to `/` only if that module is `private` or disabled in the destination space. |
| **P1 Perf** | **Eager Listener Fan-Out on Quick Capture** (`src/core/connections/Spaces.tsx:150`) | `const mode = command || current ? 'full' : route === '/' ? 'small' : 'hidden';` — tapping the mobile `+` FAB flips `mode` to `'full'` for **every enabled non-standalone module simultaneously**, firing full collection watches just to add a 1-line task or check a habit! | Scope Quick Capture subscriptions strictly to the *currently selected* capture module (and rely on the local search/capture index for cross-module parsing). |
| **P1 Craft** | **Tabular-Nums Violation** (`src/styles/index.css:614, 622`) | `.stat strong` and `.hero` explicitly set `font-variant-numeric: normal`, overriding `body { font-variant-numeric: tabular-nums }`. Net-worth totals, KPI counters, and currency figures shift width as values update — directly contradicting `AGENTS.md §6`. | Remove `font-variant-numeric: normal` from `.stat strong` and `.hero`; enforce `tabular-nums` on every numeric KPI, amount, countdown, and date. |
| **P1 Craft** | **Redundant Motion Bundle + Abrupt Sheet Exit** (`src/core/ui/Surface.tsx:4, 88` vs `src/app/Workspace.tsx:235`) | `Workspace` loads `<LazyMotion features={domAnimation}>`, yet `Tabs` wraps every tab bar in `<LazyMotion features={domMax}>`, pulling in the much heavier `domMax` feature set solely for `layoutId`. Meanwhile `Sheet` is conditionally rendered (`{open && <Sheet />}`), so closing a sheet snaps away instantly with zero exit transition. | Standardize tab ink transitions on CSS transform/opacity or `domAnimation`-compatible layout techniques so `domMax` is dropped entirely (saving ~12–15 KB gzipped!), and wrap `Sheet` in `AnimatePresence` with smooth 180ms downward exit physics. |
| **P1 Craft** | **Redundant Dashboard Connections Bar & Unused Widget Config** (`src/core/canvas/BentoCanvas.tsx:206–213, 417`) | A spare `Connections · 1 circle   Mine · Private` bar sits right under the Dashboard header even though the Space Switcher is already pinned in the top bar 80px above. Meanwhile every widget receives `config={{}}` (`BentoWidgetPlacementSchema` has no `config` field), and `4x2` is defined in `shared/schemas/base.ts:22` but omitted from `widgetSizes` in `src/core/plugins/live.ts:323`. | Remove the redundant dashboard bar (surface a subtle *Connections* invite CTA only during first-week onboarding or inside the Switcher). Add typed `config?: Record<string, unknown>` to `BentoWidgetPlacementSchema` and expose a clean widget settings gear inside Customize mode. |
| **P2 UX** | **Command Palette & Link Graph Blind Spots** (`src/core/command/CommandPalette.tsx`, `src/core/links/graph.ts:8`) | `references()` uses exact case-sensitive title equality (`i.title === label`), so `[[lisbon]]` silently fails to link to `Lisbon`. `CommandPalette` only searches currently-mounted `session.index` items — completely blind to Money transactions, Journal entries, Habit logs, Time Capsules, and items beyond the 50-doc page cap! | Normalize link matching (case-insensitive + alias/slug fallback) with live inline `[[` autocomplete popover. Build a lightweight local IndexedDB search & backlink index covering all enabled modules (0 extra Firestore reads). |

---

## 3. Module-by-Module Ruthless Audit (All 8 Modules + Platform Surfaces)

### 3.1 Habits & Routines (`src/plugins/habits/`)
- **What works well:** Four distinct habit modes (`Binary`, `Target`, `Limit`, `Routine`), non-punitive rolling consistency with rest/grace days, timezone-safe `habitRollups`, and the `Together Days` split-triangle circle heatmap.
- **What feels broken, shallow, or awkward:**
  1. **Live Bug (`engine.ts:60–63`, `Habits.tsx:194`):** Selecting `Schedule: Weekdays` in the habit editor **does nothing**. `scheduled()` checks `h.days.includes(weekday(d))` and `Every N days`, completely ignoring `h.schedule === 'Weekdays'`. Unless the user manually unselects `Sa` and `Su`, a "Weekdays" habit still fires every weekend!
  2. **Ungrouped Flat Dump (`Today.tsx:218`):** Users configure `Anchor` (`Morning`, `Afternoon`, `Evening`, `Anytime`) and `Life area`, yet the daily checklist renders all habits in a single ungrouped flat list with **no manual drag-to-reorder** and no collapsible Morning/Afternoon/Evening sections.
  3. **High Micro-Interaction Tax (`Today.tsx:218–291`):** Marking a Grace Day requires **3 taps** (`Log` → sheet → `Grace day`). `Limit` habits (e.g., "≤ 2 coffees") have *no* inline `+1` button (only `Target` does!), and tapping the ring on a multi-step `Routine` marks **every step done at once** instead of expanding the routine steps inline to tick off sequentially.
  4. **Circle Read Storm (`Graphs.tsx:163–167`):** `Group` executes **14 separate parallel Firestore queries** (`days(today, 14).map(...)`) every time the user opens Graphs in a circle!
  5. **Tab Bleed (`Habits.tsx:404`):** Circle `Discussion` accordions render below the page even when viewing the `Graphs` tab.
  6. **Missing Emotional Momentum:** Rolling % is healthy, but users still miss seeing gentle *momentum cues* ("Best week this quarter", "6 of 7 days this week", "12-day rhythm with 2 rest days") and weekday header columns in the 7/14-day `Matrix`.

### 3.2 Tasks & Focus (`src/plugins/tasks/`)
- **What works well:** Instant natural-language shorthand (`Call home tomorrow !high #family`), monthly anchor-preserving recurrence (`addMonthsLocalDate`), and Kanban drag-and-drop with `@dnd-kit`.
- **What feels broken, shallow, or awkward:**
  1. **Live Bug (`manifest.ts:21`):** `dashboardQuery` is `{ filter: { 'payload.due': day, deletedAt: null }, size: 3 }`. Because it queries equality on `today`, **overdue tasks silently vanish from `Today's Top Focus` on the Dashboard** — the exact moment a user needs to see them!
  2. **Wrong Default Landing Tab (`Tasks.tsx:294`):** Opens to `Inbox` instead of `Today`, forcing an extra tap every morning.
  3. **No Task Notes/Description (`engine.ts:11–24`):** A task only has `title` and `subtasks` — there is nowhere to paste a confirmation number, address, or context paragraph!
  4. **Minimal Parser + Zero Visual Feedback (`engine.ts:25–43`):** Only parses `today`, `tomorrow`, `YYYY-MM-DD`, `!high/normal/low`, and `#tag`. Fails on `fri`, `next mon`, `in 3d`, `every week`, or `@partner`. Also shows zero live preview chips while typing, so users don't know if their shorthand was understood until after submitting.
  5. **No Filters, No Logbook, Leaked Trash Buttons (`Tasks.tsx:360–374`):** Cannot filter by `#tag`, priority, or circle assignee; Done tasks pile up forever in the Kanban `Done` lane with no archive/logbook; and soft-deleted tasks literally dump a stack of `Restore <title>` buttons directly at the bottom of the Tasks page even though a global Trash exists in Settings.

### 3.3 Notes & Second Brain (`src/plugins/notes/`)
- **What works well:** Multi-tab crash-proof `localStorage` drafts with `navigator.locks`, non-destructive Conflict Copies with one-click merge, and server-clock-enforced Time Capsules (`Capsule.tsx`).
- **What feels broken, shallow, or awkward:**
  1. **2016 Write/Read Mode Split (`Editor.tsx:29, 100`):** Users must toggle tabs between raw `<textarea>` (`Write`) and rendered `Prose` (`Read`). Worse, `Prose.tsx` doesn't even support *italics*, `inline code`, fenced code blocks, numbered lists, clickable URLs, or clickable `[[wikilinks]]` inside the note body!
  2. **Clumsy `[[` and `/` Popups (`Editor.tsx:136–167`):** Typing `/` or `[[` renders a flat bar **underneath the entire 18rem textarea** — completely hidden below the virtual keyboard on mobile and unreachable via Arrow/Enter keys on desktop!
  3. **Buried Time Capsules (`Capsule.tsx:73`):** Sealing a letter is hidden inside an unlabeled `<details>` at the very bottom of the editor. More importantly, **when a Time Capsule's unlock date arrives, nothing on the Dashboard alerts or celebrates it** — you only discover it if you manually browse back into Notes and open that exact item!
  4. **Weak Library Ergonomics (`Notes.tsx:148–193`):** No search bar inside Notes, no notebook counts, raw comma-split tag input (`e.target.value.split(',')` leaves leading spaces and empty tags), no pinned-note inline editing in the Bento Scratchpad widget (you can't jot directly in the dashboard Scratchpad once one exists — it becomes read-only!). And just like Tasks, deleted notes leak raw `Restore ...` buttons into the notebook sidebar.

### 3.4 Money & Splits (`src/plugins/money/`)
- **What works well:** Easily the strongest engineering showcase in v1.0 — immutable double-checked ledger, exact 32-currency `BigInt` FX snapshots, statement-amount override (`foreign`), smart recurring-bill detector (`likelyBills`), multi-currency settlement simplification (`simplify`), and `"Check the books"` full-ledger auditor.
- **What feels broken, shallow, or awkward:**
  1. **Mobile Quick-Entry Drag (`Compose.tsx`):** Logging a simple €5 coffee opens a long multi-section form (tabs, amount, 32-currency dropdown, wallet select, date picker, title, 12+ category chips). There is no calculator keypad, no recent-merchant autocomplete ("Blue Bottle → Eating out, Everyday Card"), no favorite/template entries, and no saved couple split ratio preset (e.g. default 50/50 or 60/40).
  2. **Missing Transaction Memo/Notes & Tags (`engine.ts:59–82`):** `Entry` has only a 140-char `title` and one `category`. You cannot attach a receipt memo, link a transaction to a Trip or Goal (`#lisbon-2026`), or tag reimbursable items.
  3. **Known v1 FX Security Gap (`firestore.rules:222–227`, `shared/money/fx.ts:127–136`):** Firestore rules validate sanity bounds for only **4 currencies** (`EUR`, `USD`, `INR`, `IDR`). On a fresh device with empty `localStorage`, `plausible(next, null)` returns `true` unconditionally, leaving the other **28 supported currencies** (e.g., `JPY`, `GBP`, `SGD`, `KWD`, `CHF`) unguarded against a malicious first-writer poisoning `/fxRates/{day}`!
  4. **Unbounded `Splits` Read Cost Over Time (`Money.tsx:830–844`):** Opening the `Splits` tab calls `model.history()` which reads *every* `ledgerMonths` document since the circle began. At 12 months that's 12 reads; at 4 years it's 48 reads on every tab switch.
  5. **Missing Financial Depth:** No **Net Worth Over Time** curve (only a single static "Everything you hold today" number — no liabilities/loans or monthly wealth trend), no **Upcoming Cashflow Runway** (wallet balance minus upcoming bills in the next 30 days), no custom category editor (only hardcoded `expenseCategories`), and `Activity` search only sees the last 12 months loaded.

### 3.5 Scripture & Reflections (`src/plugins/scripture/`)
- **What works well:** Respects copyright completely via the 73-book / 66-book static canon (`canon.ts`), smart natural reference parser (`1 Cor 13:4-7`), automatic overlap detection ("You also kept…"), deterministic `dailyCursor` costing 1–2 reads at any scale, and pressure-free "waiting" reading plans (`Plans.tsx`).
- **What feels broken, shallow, or awkward:**
  1. **Passive Reading, Missing Study Depth:** You can keep verses and write a reflection, but there are no **Study Chains / Topical Themes** (grouping passages along a theological thread), no **Verse Memorization / Spaced Review** practice, and no **Prayer & Gratitude List** linked to passages.
  2. **Rigid Daily Verse Widget (`Verses.tsx:419–507`):** Shows one verse with no "Next verse" browse button, no quick inline reflection input, and if the user hasn't typed verse text (only a reflection), it falls back to cramped body text.
  3. **Solo-Only Reading Plans (`Plans.tsx`):** Even inside a Circle, reading plans only store one shared `done` counter — there is no per-member progress ("Both read Mark 4 today") or chapter-level shared discussion thread.
  4. **Raw Comma Tag Input (`Verses.tsx:387`):** Same whitespace-leaky `.split(',')` tag input as Notes.

### 3.6 Goals & Milestones (`src/plugins/goals/`)
- **What works well:** Clean `goalMetricProvider` decouples Goals from Habits, Tasks, Money, Scripture, and Journal without any forbidden imports; gentle pace marker (`Meter` expected tick) avoids red guilt.
- **What feels broken, shallow, or awkward:**
  1. **Hidden Write-on-Render Side Effect (`Goals.tsx:53–57`):** `useReading` fires `model.update(item, { progress: ... })` inside a `useEffect` simply by *viewing* the Dashboard or Goals page whenever an auto-linked metric changes. Opening your dashboard on two devices can trigger surprise concurrent writes and bump `revision`.
  2. **No Cross-Module Links (`Goals.tsx`):** `Goal` declares `links: Reference[]` in `engine.ts:16`, yet **`<Related />` is never rendered** and there is no UI to link Notes, Verses, or Tasks to a Goal!
  3. **Single-Metric Limitation:** Real life goals are composite (*"Run a half-marathon"* = Training Habit + Race Registration Task + Gear Budget), yet v1 allows only 1 linked metric OR milestones, not a composite progress view.
  4. **Flat Celebration & Archive:** Clicking `Mark as reached` silently moves the card to the `Reached` tab with no reflection prompt, completion date stamp, or milestone celebration memory.

### 3.7 Mood & Journal (`src/plugins/journal/`)
- **What works well:** Fast 10-second weather-icon Mood + Energy check-in, private-by-rules guarantee, lovely `Before` ("A month ago / A year ago") flashback cards, auto-assembled Weekly Reflection context from other modules, and genuinely clever server-enforced blind-reveal Circle Questions.
- **What feels broken, shallow, or awkward:**
  1. **Isolated Silo (No `[[links]]` or `Related`):** Despite having `links: Reference[]` in `engine.ts:27`, Journal provides **zero** way to link a daily reflection to a Scripture verse, Goal, Note, or Task.
  2. **Dead Year-in-Pixels Grid (`Journal.tsx:314–326`):** The 12-month pixel calendar renders inert `<i>` tags — you cannot hover/tap a bright or rough day in March to see its one-liner or jump to it!
  3. **Shallow Circle Questions After Reveal (`Questions.tsx`):** Once both partners answer a question, the interaction dead-ends — no reply/comment thread underneath the revealed answers, no favorite/bookmarking of meaningful answers, no search across past answers, and no way to export "Our Answered Questions" as a keepsake.
  4. **Fixed Mood Vocabulary & Week Questions:** The 12 feeling chips and 3 weekly review questions are hardcoded (`engine.ts:9–22, 48–52`) with no user customization or deeper emotion granularity.

### 3.8 Analytics / Insights (`src/plugins/analytics/`)
- **What works well:** Statistically bulletproof local correlation engine (`compare` in `engine.ts`), accessible custom SVG `Charts.tsx` with keyboard scrubbing and fallback data tables, and cached Dashboard snapshots (`Glance.tsx`) keeping reads minimal.
- **What feels broken, shallow, or awkward:**
  1. **Clinical Copy, Zero Visual Proof (`Insights.tsx:58–83`):** Findings display as dry text (*"A moderate link, between 0.31 and 0.72 on a scale from -1 to 1"*). Users cannot tap a finding to see **a dual-series overlay chart** visually proving how the two series moved together, or inspect the standout days.
  2. **Single-Series Chart Only (`Insights.tsx:221–244`):** You can only plot one metric at a time — no side-by-side comparison overlay (e.g., overlay Mood over Habits, or Spending over Energy).
  3. **Digest Dead-End (`Glance.tsx:167–184`):** Weekly Digest only offers `Copy as text`. You cannot archive it directly into Notes or Journal with 1 tap, nor generate Monthly/Quarterly/Annual wrap-ups.

### 3.9 Connections, Backup, Trash & Onboarding
- **Manual `summary_only` Burden (`src/core/ui/Sharing.tsx:148–181`):** Habits updates `summaries` automatically inside `logBatch`, **but Tasks, Notes, and Goals force the owner to manually open a `<details>` block and click `"Publish today's counts"` every single day!** That guarantees `summary_only` goes stale immediately.
- **Infinite Zombie Trash (`src/core/backup/TrashPanel.tsx` + `firebase/firestore.rules`):** Because `firestore.rules` contains **zero `allow delete` rules**, items past `purgeAfter` stay in Firestore forever ("kept past Mar 30" never clears), quietly consuming Spark's 1 GiB storage and cluttering Trash indefinitely. There is also no search, module filter, preview, bulk restore, or "Empty Trash" action.
- **No Relationship Templates in `Connections.tsx`:** Setting up a spouse vs. a roommate vs. a travel friend requires manually tuning 7 dropdowns every time. Also `auditLogs` is buried in a `<details>` with plain text lines and no filtering.
- **Onboarding Misses Mobile Ergonomics (`OnboardingFlow.tsx`):** Completes cleanly in under 60 seconds, yet leaves `mobilePinnedTabs: ['dashboard']`, immediately exposing the duplicate `Plugins` bottom-bar bug on mobile!

---

## 4. Concrete Fixes for Known v1 Edge Cases

### 4.1 Hardening All 32 FX Currencies on $0 Spark (No Cloud Functions)
**Problem:** `/fxRates/{day}` can be created once per UTC day by any signed-in user. Currently `firestore.rules:222–227` only range-checks `EUR`, `USD`, `INR`, and `IDR`, and a new device (`known() === null`) trusts the other 28 currencies blindly.

**Three-Layer $0 Fix:**
1. **Shipped Reference Sanity Bands (`shared/money/fx.ts`):** Bundle a tiny ~600-byte static baseline table (`REFERENCE_EUR_RATES_MICROS`) updated at release time, with generous wide-band validation (e.g., `0.25x` to `4.0x` of reference for major currencies; `0.15x` to `6.0x` for emerging currencies). Even on a brand-new device with empty `localStorage`, `plausible(shared, last)` validates against `last ?? REFERENCE_EUR_RATES_MICROS`. If `/fxRates/{day}` fails plausibility on *any* of the 32 currencies, the client immediately rejects the shared cache and fetches directly from `api.frankfurter.dev` / `@fawazahmed0/currency-api`.
2. **Tighter Firestore Rules Validation (`firebase/firestore.rules`):** Keep rules compact by validating every required currency key exists as a positive integer within wide sanity bands (or grouped by magnitude tier: strong `0.1–5 EUR`, medium `5–500 EUR`, weak `500–500k EUR`) so no attacker can write `JPY: 1` or `GBP: 999999999`.
3. **Dual-Source First-Write Confirmation:** When a client is the first writer of the day, cross-check `asOf` freshness and plausibility against `REFERENCE_EUR_RATES_MICROS` before publishing to `/fxRates/{day}`. Cost: **0 extra reads, 0 server compute.**

### 4.2 Smart Zero-Cron Trash Lifecycle on Spark
**Problem:** Spark has no free scheduled Cloud Functions to auto-purge records after 30 days.

**Three-Layer $0 Fix:**
1. **Guarded `allow delete` in `firestore.rules`:** Allow permanent deletion **only** by the owner (or item author/owner in circles) **only** when `resource.data.deletedAt != null` — preserving the soft-delete safety net (live items can NEVER be hard-deleted directly; they must enter Trash first).
2. **Lazy Client-Side Auto-Housekeeping Prompt:** When a user opens `Trash` (or once per week on app idle), count records where `purgeAfter < now`. Show a calm, non-destructive banner: *"4 items have passed their 30-day window. [Review & Clear Expired] [Keep for now]"* — or let users opt into *"Auto-clear expired items when I open Trifena"* (default OFF for zero-data-loss conservatism).
3. **Full Trash Controls:** Add module filter chips, item preview sheet, bulk Restore, single "Delete permanently" (with confirmation), and "Empty Trash" (requires typing `EMPTY`).

### 4.3 Effortless Real-World Mobile Capture (< 3 Seconds)
**Problem:** Currently tapping `+` opens a tabbed sheet that subscribes to all enabled modules and forces picking tabs + scrolling forms.

**Concrete Redesign:**
- **Unified Omnibox First, Structured Tabs Second:** Tapping `+` opens a bottom sheet anchored tightly above the mobile keyboard (`visualViewport`-aware) with a single auto-focused input: *"What happened or what's on your mind?"*
  - Typing `14.50 lunch #food` shows a live preview chip `[Money · -€14.50 · Eating out · Everyday Card]` → tap **Save** (1 tap!).
  - Typing `Call dentist fri !high` shows `[Task · Fri · High]` → tap **Save**.
  - Typing `Ps 23:1` shows `[Scripture · Psalm 23:1]` → tap **Save**.
- **1-Tap Quick-Action Row Directly Underneath:** Remember the user's top 4 enabled micro-actions (*Check Habit*, *10s Mood*, *Log Expense*, *Voice/Note*) for thumb-first capture without typing a single character.

---

## 5. Prioritized "Make v1.0 Feel Magical" Refinement Spec

These **18 targeted refinements** elevate existing v1.0 from "reliable prototype" to "tactile daily love affair" **before** a single new module is even added.

| Priority | Refinement | Exact Targets | Impact on Daily Feel | Complexity |
|---|---|---|---|---|
| **P0-1** | Fix mobile bottom nav (true pinned slots, eliminate duplicate `Plugins` tab, seed defaults in Onboarding) | `AppShell.tsx`, `PluginManagerPage.tsx`, `OnboardingFlow.tsx` | Eliminates the single most obvious mobile flaw | **S** |
| **P0-2** | Fix `<Feed>` pagination leak above sticky header + keep circles cached offline + preserve route on space switch | `Spaces.tsx` | Eliminates layout breakage & subway offline frustration | **M** |
| **P0-3** | Fix Habits `Weekdays` schedule bug + group daily habits by Time-of-Day Anchor (`Morning/Afternoon/Evening`) + inline Routine stepping & 1-tap Grace Day | `habits/engine.ts`, `habits/Today.tsx`, `habits/Habits.tsx` | Transforms Habits from flat list into real daily ritual | **M** |
| **P0-4** | Fix Tasks overdue dashboard query bug + default to `Today` tab + add task `notes` field + rich NL parser with live preview chips + remove leaked inline Trash buttons | `tasks/manifest.ts`, `tasks/engine.ts`, `tasks/Tasks.tsx` | Makes Tasks genuinely trustworthy as a daily driver | **M** |
| **P0-5** | Add URL deep linking (`/p/$pluginId/$view/$itemId`) + Desktop Right Inspector Drawer | `router.tsx`, `Workspace.tsx`, `AppShell.tsx` | Browser Back works; link/inspect items without losing context | **M** |
| **P0-6** | Enforce `tabular-nums` on `.hero` & `.stat strong` + refine 4-tier button hierarchy + unify `Motion` (`domAnimation` only, `AnimatePresence` sheets) | `styles/index.css`, `ui/Surface.tsx` | Immediate visual & tactile leap from prototype to crafted product | **S** |
| **P1-1** | Unified Omnibox Quick-Capture (`+` & `Cmd+K`) + stop `Spaces.tsx` full-listener fan-out on capture open | `CommandPalette.tsx`, `Spaces.tsx`, `core/capture/` | Cuts mobile logging time from ~12s to ~3s & saves Spark reads | **L** |
| **P1-2** | Live Hybrid Markdown Editor in Notes (italics, code, clickable `[[links]]`, cursor-anchored `/` & `[[` floating popovers, case-insensitive fuzzy linking) | `notes/Editor.tsx`, `ui/Prose.tsx`, `links/graph.ts` | Elevates Notes to Bear/Craft-level writing pleasure | **L** |
| **P1-3** | Auto-publish `summary_only` daily counts inside `useItems` write batches (eliminating manual "Publish" button for Tasks/Notes/Goals) | `ui/Sharing.tsx`, `data/items.ts` | Makes privacy-preserving partner sharing actually effortless | **M** |
| **P1-4** | Harden all 32 FX currencies (`REFERENCE_EUR_RATES_MICROS` + rules sanity bands) + Money memo/tags + recent merchant quick-fill + incremental `ledgerSplitSummary` rollup | `shared/money/fx.ts`, `money/Compose.tsx`, `money/Money.tsx`, `firestore.rules` | Closes v1 security limit, speeds mobile expense entry, caps Splits reads | **M** |
| **P1-5** | Zero-cron Trash lifecycle: guarded `allow delete` for `deletedAt != null`, expired-items review prompt, filter/preview/Empty Trash | `TrashPanel.tsx`, `firestore.rules` | Stops infinite storage bloat while keeping 30-day safety net | **S** |
| **P1-6** | Fix Goals write-on-render side effect (`useReading` → explicit sync or debounced dirty check) + wire `<Related />` into Goals & Journal | `goals/Goals.tsx`, `journal/Journal.tsx` | Stops surprise dashboard writes & connects Goals/Journal to link graph | **S** |
| **P1-7** | Surface unlocked Time Capsules proactively on Dashboard + clickable Journal Year-in-Pixels + post-reveal Circle Question replies | `notes/Capsule.tsx`, `journal/Journal.tsx`, `journal/Questions.tsx` | Turns buried v1 gems into emotional high points | **M** |
| **P1-8** | Fix Habits circle `Group` 14-query storm (pack circle summaries monthly) + remove `Discussion` bleed on Graphs tab | `habits/Graphs.tsx`, `habits/Habits.tsx`, `habits/engine.ts` | Cuts circle Habits Graphs reads from 14+ to 1–2 | **M** |
| **P2-1** | Interactive dual-series correlation overlay chart in Insights + 1-tap "Save Weekly Digest to Journal/Notes" | `analytics/Insights.tsx`, `analytics/Glance.tsx` | Makes Insights visually convincing and permanently archivable | **M** |
| **P2-2** | Per-widget Bento `config` support + enable `4x2` size + remove redundant Dashboard Connections strip + drag-reorder in `PluginManagerPage` | `shared/schemas/base.ts`, `BentoCanvas.tsx`, `PluginManagerPage.tsx` | Unlocks true multi-instance customized dashboards | **M** |
| **P2-3** | Inline editable Pinned Scratchpad widget on Dashboard + clean pill-based Tag input component (fixing raw comma-split across Notes & Scripture) | `notes/Notes.tsx`, `scripture/Verses.tsx`, `core/ui/` | Removes small rough edges that betray "prototype" feel | **S** |
| **P2-4** | Relationship sharing recipes in Connections ("Spouse", "Accountability Partner", "Travel Group") + visual permission matrix | `connections/Connections.tsx`, `connections/model.ts` | Makes starting a shared space feel warm and 1-tap clear | **S** |
