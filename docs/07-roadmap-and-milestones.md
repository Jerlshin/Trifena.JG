# 07 — Delivery Roadmap & Testable Milestones

> **Execution Strategy:** Deliver Trifena in **vertical, end-to-end deployable slices**—never build six half-finished plugins before verifying auth, security rules, backups, and live Cloud Run hosting. Every phase has explicit **Exit Criteria**, **Security & Quota Verification Checks**, and **Risk Mitigations**.

> **Status: Phases 0 to 5 shipped as version 1.0.** This page records the original plan. [Version 1.0](10-v1-verification.md) describes what was built, including where it differs.

---

## Phase 0 — Discovery, Competitor Research, Architecture & Setup *(Approved & Locked)*

- **Goal:** Lock product vision, competitor insights, $0 hosting longevity guarantees, plugin contracts, RBAC security blueprint, visual design system, tech stack ADRs, and repository foundation.
- **Deliverables:** `/docs/00` through `/docs/07`, root `README.md`, `AGENTS.md`, `.gitignore`, `.env.example`.
- **Approved Lock-Ins:** Direction A (*Linen & Ink*), Cloud Firestore via Repository interfaces, Vite 6 + React 19 + TS strict + TanStack Router + Tailwind v4 + Radix UI + Recharts (lazy) + Hono Node 22/24, Google Sign-In only for v1, default primary currencies (`EUR`, `IDR`, `INR`, `USD`), timezone-safe `YYYY-MM-DD` + IANA local dates, ISO-4217 currency-aware minor units, and lazy-fetched daily FX caching.
- **Exit Criteria:**
  - All 8 architecture docs reviewed, approved, committed, and pushed to `origin main`.
- **Security & Quota Checks:** Zero secrets committed; `.gitignore` protects `.env*` and emulator caches.
- **Risk Area:** Scope creep before Phase 1 approval → mitigated by strict Phase 0 hard stop.

---

## Phase 1 — Lean Core Shell Foundation, JSON Backup & First Live Smoke Deploy

- **Goal:** Ship a lean, fast, installable PWA shell ready for Cloud Run Starter Tier with Google Sign-In, *Linen & Ink* theming, Plugin Registry skeleton, 60-second onboarding, plain JSON export/import (`schemaVersion`), baseline `firestore.rules`, and strict architectural lint boundaries.
- **Vertical Slice Deliverables:**
  - Repo scaffold (`Vite 6` + `React 19` + `TanStack Router` + `Tailwind v4` + `Radix UI` + `Hono` Node 22/24 server + `Biome` + `dependency-cruiser` + `Vitest` + `Playwright` + `Firebase` config/rules).
  - **Shared Pure Foundation (`shared/`):** Timezone-safe `YYYY-MM-DD` + IANA date helpers (`shared/dates/`), currency-aware ISO-4217 minor-unit engine (`shared/money/` — 0/2/3-decimal exponents + `Intl.NumberFormat`, never hardcoded `/ 100`), and Zod schemas (`schemaVersion` base doc + Backup v1).
  - **Auth & Isolation:** Google Sign-In via clean `AuthAdapter` interface (extensible for Email/Password later), `/users/{uid}` bootstrap, local IndexedDB wipe on sign-out, plus clean local in-memory/localStorage dev adapter when Firebase keys aren't configured yet.
  - **Design System Implementation (*Linen & Ink*):** Light/Dark/System + 4 subtle accents, adaptive Desktop Sidebar / Tablet Rail / Mobile 4-Tab + `+` FAB shell, `Cmd+K` Command Palette skeleton, Sync & Offline Status Bar, Undo toast controller.
  - **Plugin Registry & Onboarding:** Manifest loader, Plugin Manager UI (toggle/reorder), 3-step < 60s Starter Preset onboarding (default currencies `EUR`, `IDR`, `INR`, `USD`), and empty customizable Bento Canvas skeleton.
  - **Lean Zero-Data-Loss Core:** `schemaVersion` & soft-delete `deletedAt` fields baked into base data schemas, plus **plain JSON full export + verified dry-run round-trip import** (Web Crypto `.trifena.enc` encryption & full 30-day Trash UI polish intentionally deferred to Phase 5 so Phase 1 ships fast).
  - **Cloud Run Direct-Upload Runtime:** `0.0.0.0:${PORT:-8080}`, `GET /healthz`, `.gcloudignore`, production `dist/client` + `dist/server` packaging, and live `.cloud.run` smoke verification workflow (target region configurable on first provision, e.g., `europe-west3` or `asia-southeast1`).
- **Exit Criteria:**
  - Installable PWA verified across Desktop (`1440×900`), Tablet (`820×1180`), and Mobile (`390×844` + offline toggle) with `@axe-core` WCAG 2.1 AA checks passing in Light & Dark modes.
  - Initial Core Shell JS bundle < 180 KB gzipped; `tsc --noEmit`, Biome, `dependency-cruiser`, and Vitest all pass cleanly.
  - Round-trip plain JSON backup → wipe space → dry-run & import passes 100% lossless in Vitest.
  - Built Hono Node 22/24 server boots locally on `0.0.0.0:8080`, passes `GET /healthz`, serves PWA + security headers, and is ready for Antigravity Remote Agent `.cloud.run` deploy + Firebase Auth domain sync.
- **Security & Quota Verification Checks:**
  - Baseline `firebase/firestore.rules` (deny-by-default + strict `/users/{uid}` owner isolation) + rules unit test suite written and ready for Emulator verification.
  - Verify signed-out incognito & second test account cannot access Account A's documents.
  - Cold-open dashboard reads ≤ 10 Firestore docs.
- **Estimated Risk Areas:**
  - *Firebase Auth `auth/unauthorized-domain` on `.cloud.run`:* Mitigated by explicit deploy checklist step syncing authorized domains.
  - *Starter Tier locked region choice:* Confirm optimal region (`europe-west3` or `asia-southeast1`) before first resource creation.
  - *`.gcloudignore` accidentally excluding `dist/`:* Verified locally with dry-run bundle packaging before remote deploy.

---

## Phase 2 — Connections, Granular RBAC & Core Daily Plugins (Habits, Tasks, Notes)

- **Goal:** Make Trifena genuinely useful every single day for a solo user AND a connected pair/circle, backed by production-hardened security rules.
- **Vertical Slice Deliverables:**
  - **Connections & Circles Engine:**
    - Cryptographic 60-bit Crockford Base32 invite codes + local SVG QR + `/join#code=` fragment link + TTL + maxUses + instant revoke.
    - Rate-limited `/api/invites/validate` on Cloud Run.
    - Two-step mutual approval inbox + unified `circles` / `memberships` / `userShares` management UI.
    - Granular per-module & per-item RBAC matrix (`private`, `summary_only`, `view_only`, `comment`, `contribute`, `full_edit`) + instant revoke.
    - Unmistakable Top Space Switcher (`Mine` / `Partner [Shared]` / `Our Shared Space`) with subtle tinted context ribbon.
  - **Plugin 1 — `habits`:**
    - Binary, measurable/quantitative, limit/quit, and routine-checklist habits; flexible schedules; Rest & Grace/Skip days; retroactive past-day logging + per-day notes; time-of-day anchors & life areas.
    - Rich personal visualizations from monthly `rollups`: interactive weekly matrix grid, full-year/monthly calendar heatmaps, `7D/30D/90D/YTD` rolling consistency & target-progress charts, day-of-week & time-of-day breakdown.
    - Connected / grouped visualizations: shared circle habits, combined *"Together Days"* heatmap, side-by-side grouped consistency bars & overlaid trend curves, and `summary_only` Ambient Partner Pulse with 1-tap gentle cheers.
  - **Plugin 2 — `tasks`:** Fast capture with inline shorthand parsing (`tomorrow !high #tag`), subtasks, recurring rules, Today/Upcoming/Kanban views, shared circle assignment.
  - **Plugin 3 — `notes`:** Clean Markdown editor, slash shortcuts, pinned Scratchpad widget, Personal vs. Shared Notebooks, `[[bidirectional]]` links, revision conflict-copy guard, Time-Capsule lock (`unlockAt`).
  - **Interactive Bento Canvas:** Drag-and-drop (`@dnd-kit`) + resize variants (`1×1`, `2×1`, `2×2`, `4×1`) stored per viewport (`desktop`, `tablet`, `mobile`).
- **Exit Criteria:**
  - Two real accounts connect via invite code + explicit approval, verify `summary_only` habits pulse works without leaking private habit notes, verify shared tasks/notes edit cleanly, and verify instant revocation blocks access immediately.
  - Toggling Habits/Tasks/Notes OFF removes every nav item, widget, Quick-Add entry, and active listener while preserving all records on re-enable.
  - Tap-to-capture a habit check or task on mobile takes ≤ 2 taps / < 5 seconds offline and syncs on reconnect.
- **Security & Quota Verification Checks:**
  - Full **9-scenario Firestore Emulator RBAC test matrix** (`docs/04`) passes in CI (signed-out, owner, stranger, unapproved invitee, expired/revoked invite, `summary_only` vs raw entry isolation, `viewer` write denial, role escalation denial).
  - Emulator quota harness verifies active Dashboard cold load ≤ 25 reads and Notes typing debounce writes ≤ 1 write per 1.5s burst.
- **Estimated Risk Areas:**
  - *Firestore Rules `get()` call budget (max 10 per eval):* Mitigated by deterministic composite doc IDs (`{circleId}_{uid}` and `{ownerUid}_{viewerUid}`) costing 1 `get()`.
  - *Offline concurrent note edits:* Tested explicitly via two-tab Playwright offline test confirming non-destructive Conflict Copy creation.

---

## Phase 3 — Multi-Currency Money Ledger, Shared Splits & Unified Analytics Hub

- **Goal:** Replace Splitwise + Monarch/Spendee with a bulletproof integer-unit multi-currency finance engine and unlock dynamic cross-plugin analytics.
- **Vertical Slice Deliverables:**
  - **Shared Money Foundation (`shared/money/`):** Strict integer `minorUnits` + ISO-4217 exponent arithmetic, deterministic largest-remainder split allocator, immutable frozen `fxSnapshot` model, 100% Vitest unit coverage.
  - **Zero-Cost Lazy Daily FX Pipeline:** Cloud Run `GET /api/fx/latest` lazily fetches on the first request of each UTC calendar day when `/fxRates/{YYYY-MM-DD}` is absent (zero scheduled cron job required on Starter Tier), blending Frankfurter v2 + `@fawazahmed0/currency-api` CDN fallback → cached in `/fxRates/{YYYY-MM-DD}` + IndexedDB offline cache + latest-cached/manual FX override fallback.
  - **Plugin 4 — `money`:**
    - Personal & Shared multi-currency wallets, `expense`/`income`/`transfer`/`adjustment` types.
    - Mobile numeric-keypad Quick-Add sheet (< 6 seconds per entry).
    - Monthly category envelopes & calm pacing bars; recurring bills/subscriptions tracker.
    - Integrated circle expense splits (`equal`, `exact`, `percentage`, `shares`) + live simplified pairwise settlement balances + 1-tap Settle transfer.
    - Immutable audit trail (`auditLogs`), reversal-based edits for reconciled transactions, built-in **"Reconcile Ledger"** verifier, and RFC-4180 CSV export.
    - Lazy-loaded Recharts trends (cashflow, category breakdown, burn rate, savings rate, multi-currency net worth) driven strictly by pre-computed monthly `rollups`.
  - **Plugin 5 — `analytics` (Unified Insights Hub):**
    - Dynamically discovers enabled plugins via `analyticsProvider`.
    - Customizable KPI ribbon, date-range switcher (`7D`/`30D`/`90D`/`YTD`/`Custom`), streak vs. consistency toggle, personal vs. shared comparison (when permitted).
- **Exit Criteria:**
  - Zero floating-point math anywhere in finance module (verified by unit tests across EUR, USD, INR, JPY 0-decimal, KWD 3-decimal, and 3-way €10.00 split penny allocation).
  - Historical transaction converted totals remain 100% unchanged when next day's FX rate shifts.
  - 12-month cashflow & net worth dashboard renders in **≤ 15 Firestore reads** via monthly `rollups`.
- **Security & Quota Verification Checks:**
  - Emulator tests confirm `txMinorUnits`, `txCurrency`, `createdBy` cannot be silently mutated or deleted on posted transactions, and `auditLogs` are strictly append-only.
  - Emulator tests confirm personal wallets remain invisible to connected partners while shared circle wallets honor `view_only` / `contribute` / `full_edit`.
  - FX upstream API called at most **1 time per calendar day** globally across all users.
- **Estimated Risk Areas:**
  - *Cross-currency transfer double-counting:* Ensure `transfer` transactions move balances between wallets without inflating `income` or `expense` monthly rollups.
  - *Concurrent offline split transactions:* Verify deterministic client UUIDs + rollup reconciliation prevent drift when both partners log expenses offline on a trip.

---

## Phase 4 — Scripture & Study, Goals, Mood/Journal & Creative Differentiators

- **Goal:** Complete the initial 8-plugin Life-OS catalog and ship Trifena's high-craft differentiators that make users fall in love long-term.
- **Vertical Slice Deliverables:**
  - **Plugin 6 — `scripture`:**
    - Bundled static **73-book Catholic + 66-book Protestant canonical metadata index** (~6 KB JSON: books, chapter counts, verse counts — zero copyrighted Bible text, zero external API needed).
    - Granular structured **Book → Chapter → Verse/Range → Translation Tag (`RSV-2CE`, `NABRE`, `ESV`, `Custom…`)** picker with user-entered verse/quote text and Markdown reflection/study notes.
    - Personal Daily Verse / Quote Bento card (rotates through user's own library), mood/theme collections, topical/cross-reference study codes, shame-free reading plans, optional external reader deep link, and 1-tap **Verse-to-Reflection** linking into Journal/Notes.
  - **Plugin 7 — `goals`:** Short/long-term personal & shared goals with live progress auto-linked via Core Registry contracts to Money savings wallets, Habit counts, and Task milestones.
  - **Plugin 8 — `journal`:** 10-second Mood/Energy check-in widget, context tags, morning/evening prompts, weekly reflection wizard, optional **Blind-Reveal** shared weekly partner question.
  - **Creative Polish & Differentiators:**
    - **Sunday Automated Digest** aggregating `getWeeklyDigestSummary()` across enabled plugins.
    - **Local Cross-Module Correlation Experiments** in Analytics (client-side Spearman/Pearson correlations gated at ≥ 14 paired days — e.g., Habit consistency vs. Mood or Discretionary Spend).
    - Gentle monthly **Portable Backup Reminder** card inside Settings & Sunday Digest.
- **Exit Criteria:**
  - All 8 plugins pass `PluginExportAdapter` / `PluginImportAdapter` full round-trip backup verification.
  - Enabling/disabling any subset of the 8 plugins cleanly updates Analytics, Search, Quick-Add, Sidebar, Mobile bottom tabs, and Bento Canvas with zero stale UI or console errors.
  - Structured 73-book scripture entry, personal library rotation, and reading plans work 100% offline with zero external API calls.
- **Security & Quota Verification Checks:**
  - Verify `journal` entries default strictly to `private` and blind-reveal shared answers remain hidden from partner until both submit (or strictly scoped to circle contribution state).
  - Verify local correlation engine performs **0 extra Firestore reads** (reuses loaded rollup/time-series data).
- **Estimated Risk Areas:**
  - *Canonical numbering differences (e.g., Psalm numbering in Catholic/Septuagint vs. Masoretic editions):* Keep chapter/verse upper bounds flexible (soft suggestions with manual override allowed) so users reading RSV-2CE, DRA, or other editions are never blocked by strict validation.
  - *Noisy bogus correlations:* Enforce minimum sample size (≥ 14 days), modest confidence wording (*"Observed pattern — not causation"*), and opt-in toggle.

---

## Phase 5 — Production Hardening, Quota Stress Simulation & Real-Device Craft

- **Goal:** Stress-test Trifena for multi-year durability, accessibility excellence, offline reliability, and zero-drama disaster recovery.
- **Vertical Slice Deliverables:**
  - **Accessibility & Craft Audit:** Full Playwright `@axe-core` sweep (Light + Dark × all 4 accents), keyboard-only E2E walkthrough, screen-reader landmarks audit, `prefers-reduced-motion` verification.
  - **Performance & Bundle Audit:** Verify Core Shell < 180 KB gzipped, zero unused plugin chunks loaded, Lighthouse Mobile Performance/PWA/Accessibility/Best Practices all ≥ 95, Cloud Run cold start < 1.5s.
  - **Quota Stress Simulation:** Scripted Emulator workload simulating 2, 10, and 50 active daily users (1 year of seeded data) confirming daily reads stay well below 35% of Spark 50k cap and total storage remains minimal.
  - **Deferred Phase 1 Data-Safety Polish:** Ship Web Crypto AES-GCM `.trifena.enc` passphrase-encrypted archive export/import and full 30-day Soft-Delete Trash UI (restore/empty controls over the `deletedAt` tombstones captured since Phase 1).
  - **Disaster Recovery & Portability Drill:** Execute a real end-to-end **Backup & Restore Drill**: export encrypted `.trifena.enc` + JSON + CSV from live app → spin up clean empty Firestore project/emulator → decrypt & import → assert 100% record parity and reconciled wallet balances down to the last minor unit.
  - **Real-Device Mobile PWA Verification:** Test installed standalone PWA on real iOS Safari and Android Chrome (notch safe areas, virtual keyboard overlay in Quick-Add money keypad, offline flight-mode toggle, invite QR scan).
- **Exit Criteria:**
  - Zero critical/high security, accessibility, data-integrity, or quota findings.
  - Complete operational runbook documented for ongoing personal use, backups, and future Phase 6+ plugins (`countdowns`, `media`, `fitness`, `decisions`).
- **Estimated Risk Areas:**
  - *iOS Safari PWA quirks (IndexedDB eviction after long inactivity, keyboard viewport resize):* Mitigated by cloud sync re-hydration on open, `visualViewport` handling on Quick-Add bottom sheet, and explicit safe-area testing on real iOS hardware.
