# 03 — Plug-and-Play Plugin Architecture & Feature Catalog

> **Core Idea:** Trifena is a **thin, fast, serene Core Shell** hosting **manifest-driven, lazy-loaded Domain Plugins**. Every feature domain is registered against a single strict TypeScript contract so plugins never tangle with each other, disabled plugins cost zero UI clutter and zero runtime overhead, and new life-OS modules can be added in Phase 3+ without touching core shell internals.

---

## 1. Architectural Pattern: Manifest-Driven Plugin Registry

```
┌───────────────────────────────────────────────────────────────────────────┐
│                          TRIFENA CORE SHELL                               │
│  Auth · Profile · Layout Canvas · Plugin Manager · Circles/RBAC · Search  │
│  Quick-Add (+ / Cmd+K) · Theme Tokens · Backup/Export · Sync Status Bar   │
└───────────────────────────────────┬───────────────────────────────────────┘
                                    │ Registers via PluginRegistry
         ┌──────────────────────────┼──────────────────────────┐
         ▼                          ▼                          ▼
┌─────────────────┐      ┌─────────────────────┐    ┌─────────────────────┐
│ Plugin: Habits  │      │ Plugin: Money       │    │ Plugin: Analytics   │
│ (lazy chunk)    │      │ (lazy chunk)        │    │ (discovers enabled  │
│ - widgets       │      │ - widgets           │    │  analyticsProviders │
│ - quickCapture  │      │ - quickCapture      │    │  dynamically!)      │
│ - analyticsProv │      │ - analyticsProv     │    └─────────────────────┘
│ - export/import │      │ - export/import     │
└─────────────────┘      └─────────────────────┘
         │                          │
         └──────────────┬───────────┘
                        ▼
      ┌───────────────────────────────────┐
      │   Core DataStore / Repository     │
      │ (Scoped by activeSpace: Personal  │
      │  or Circle + RBAC permission guard)│
      └───────────────────────────────────┘
```

### Design Invariants
1. **Unidirectional Dependency:** Plugins may import from `src/core/*` (design tokens, UI primitives, repository adapters, plugin SDK types). **Plugins MUST NEVER directly import another plugin's internal files.** Cross-plugin integration (e.g., Analytics reading Habits + Money, or Goals tracking a Money savings target, or Scripture linking to a Journal entry) happens exclusively via Core Shell's typed **Registry Contracts** (`analyticsProvider`, `linkableEntities`, `goalMetricProvider`).
2. **Code-Split by Default:** Every plugin's route views and heavy dashboard widgets are dynamically imported (`React.lazy(() => import(...))`). If a user disables **Money** or **Bible Study**, their browser downloads **0 KB** of those plugin bundles.
3. **Manifest-First Discovery:** Only lightweight plugin metadata manifests (~1 KB each) are registered at boot so the Plugin Manager, Navigation Builder, Command Palette, and Analytics Hub know what exists.

---

## 2. Formal Plugin Contract (`src/core/plugins/types.ts`)

```ts
import type { ComponentType } from 'react';
import type { z } from 'zod';

export type PluginCategory =
  | 'productivity'
  | 'wellbeing'
  | 'finance'
  | 'reflection'
  | 'analytics'
  | 'social_shared';

export type PermissionScope =
  | 'private'
  | 'summary_only'
  | 'view_only'
  | 'comment'
  | 'contribute'
  | 'full_edit';

export type WidgetSize = '1x1' | '2x1' | '2x2' | '4x1' | '4x2';

export interface SpaceContext {
  spaceType: 'personal' | 'circle';
  spaceId: string;               // uid for personal, circleId for shared
  viewerUid: string;
  effectiveScope: PermissionScope;
  readOnly: boolean;
}

export interface PluginRouteDefinition {
  path: string;                  // e.g. '/habits', '/money/wallets'
  title: string;
  navLabel?: string;             // Shown in sidebar / mobile tab bar if pinned
  icon: string;                  // Lucide icon token
  lazyComponent: () => Promise<{ default: ComponentType<{ context: SpaceContext }> }>;
  mobilePinnable?: boolean;      // Eligible for bottom 4-tab bar
}

export interface DashboardWidgetDefinition<TConfig = Record<string, unknown>> {
  widgetId: string;              // Unique within plugin, e.g. 'habits.today_ring'
  title: string;
  description: string;
  supportedSizes: WidgetSize[];
  defaultSize: WidgetSize;
  minRequiredScope: PermissionScope; // e.g. 'summary_only' for Partner Pulse!
  configSchema?: z.ZodType<TConfig>;
  lazyComponent: () => Promise<{
    default: ComponentType<{
      context: SpaceContext;
      size: WidgetSize;
      config: TConfig;
    }>;
  }>;
}

export interface QuickCaptureAction {
  actionId: string;              // e.g. 'money.log_expense'
  label: string;                 // e.g. 'Log Expense'
  shortcutHint?: string;         // e.g. 'E' inside Quick-Add / Cmd+K
  icon: string;
  keywords: string[];            // Search aliases in Cmd+K ('spend', 'paid', 'cost')
  minRequiredScope: PermissionScope; // Typically 'contribute' or 'full_edit'
  lazySheetComponent: () => Promise<{
    default: ComponentType<{
      context: SpaceContext;
      onComplete: () => void;
      onCancel: () => void;
    }>;
  }>;
}

export interface NormalizedKPI {
  id: string;
  pluginId: string;
  label: string;
  value: number;
  formattedValue: string;        // e.g. '86%', '€1,240.00'
  unit?: string;
  deltaPercent?: number;         // Comparison vs previous equal period
  trendDirection?: 'up_good' | 'down_good' | 'neutral';
  sparkline?: number[];
}

export interface NormalizedTimeSeriesPoint {
  date: string;                  // ISO 'YYYY-MM-DD'
  value: number;
  label?: string;
  metadata?: Record<string, string | number>;
}

export interface NormalizedTimeSeries {
  seriesId: string;
  pluginId: string;
  label: string;
  unit: string;                  // e.g. 'percent', 'minor_units', 'count', 'score_1_5'
  aggregation: 'sum' | 'avg' | 'rate' | 'last';
  points: NormalizedTimeSeriesPoint[];
  correlatable: boolean;         // Eligible for cross-module correlation experiments
}

export interface DateRange {
  startDate: string;             // 'YYYY-MM-DD'
  endDate: string;               // 'YYYY-MM-DD'
}

export interface PluginAnalyticsProvider {
  getKPIs(context: SpaceContext, range: DateRange): Promise<NormalizedKPI[]>;
  getTimeSeries(context: SpaceContext, range: DateRange): Promise<NormalizedTimeSeries[]>;
  getWeeklyDigestSummary?(context: SpaceContext, weekIso: string): Promise<{
    headline: string;
    highlights: string[];
  }>;
}

export interface SearchableItem {
  id: string;
  pluginId: string;
  entityType: string;
  title: string;
  subtitle?: string;
  tags: string[];
  routePath: string;
  updatedAt: string;
}

export interface PluginSearchIndexer {
  /** Queries local IndexedDB / cached records only — never triggers bulk cloud reads */
  searchLocal(context: SpaceContext, query: string, limit: number): Promise<SearchableItem[]>;
}

export interface ExportPayload {
  pluginId: string;
  schemaVersion: number;
  exportedAt: string;
  records: Record<string, unknown[]>; // Keyed by logical collection name
}

export interface ImportDryRunResult {
  toInsert: number;
  toUpdate: number;
  toSkip: number;
  warnings: string[];
}

export interface PluginExportAdapter {
  exportJson(context: SpaceContext): Promise<ExportPayload>;
  exportCsv?(context: SpaceContext): Promise<Array<{ filename: string; csvContent: string }>>;
}

export interface PluginImportAdapter {
  dryRunImport(
    context: SpaceContext,
    payload: ExportPayload,
    mode: 'skip_existing' | 'merge_newer' | 'replace'
  ): Promise<ImportDryRunResult>;
  commitImport(
    context: SpaceContext,
    payload: ExportPayload,
    mode: 'skip_existing' | 'merge_newer' | 'replace'
  ): Promise<{ imported: number; skipped: number }>;
}

export interface PluginMigrationHook {
  fromVersion: number;
  toVersion: number;
  migrateDocument(entityType: string, rawDoc: Record<string, unknown>): Record<string, unknown>;
}

export interface SharingCapabilities {
  supportsCircleSharing: boolean;
  supportedScopes: PermissionScope[];
  defaultSharedScope: PermissionScope;
  supportsSummaryOnlyView: boolean;  // e.g., Habits & Mood support summary_only; Notes typically doesn't
  supportsItemLevelOverride: boolean; // e.g., Individual wallets or notebooks can stay private
}

export interface TrifenaPluginManifest<TSettings = Record<string, unknown>> {
  id: string;                        // Immutable kebab-case ID, e.g. 'habits', 'money', 'scripture'
  version: string;                   // SemVer, e.g. '1.0.0'
  schemaVersion: number;             // Current document schema version integer
  displayName: string;
  shortDescription: string;
  category: PluginCategory;
  icon: string;                      // Lucide icon name
  defaultEnabled: boolean;           // Used only if user picks 'Build from Scratch' or defaults
  requiredPermissions: PermissionScope[];
  settingsSchema: z.ZodType<TSettings>;
  defaultSettings: TSettings;
  routes: PluginRouteDefinition[];
  dashboardWidgets: DashboardWidgetDefinition[];
  quickCaptureAction?: QuickCaptureAction;
  analyticsProvider?: PluginAnalyticsProvider;
  searchIndexer?: PluginSearchIndexer;
  exportAdapter: PluginExportAdapter;
  importAdapter: PluginImportAdapter;
  migrationHooks: PluginMigrationHook[];
  sharingCapabilities: SharingCapabilities;
}
```

### Added with modules v3

The listing above is the first contract. `src/core/plugins/types.ts` is the authority. A manifest can now also declare when a record wants to be seen (`soon`), when it is finished (`finished`, `happened`), what someone else may tick (`helps`), its measures for Goals and Insights, its facts about another record, its days for The River, and a reader for typed sentences (`omnibox`). All of these are optional. Modules still never import each other: they meet only through these contracts. [Build contracts](modules-v3/06-build-contracts.md) explains how to use each one.

---

## 3. Core Shell Responsibilities (Always Active)

The Core Shell owns everything horizontal so plugins remain remarkably small and focused:

1. **Identity & Auth Gate:** Firebase Auth (Google Sign-In + optional email/password), session persistence, account isolation bootstrap.
2. **Profile & Preferences Engine:** User display name, timezone, week-start day (Mon/Sun), default display currency, quiet hours, backup reminder cadence.
3. **Adaptive Bento Canvas & Layout Engine:** Stores per-viewport widget layout (`desktop`, `tablet`, `mobile`), supports drag-and-drop reorder, resize between widget `supportedSizes`, add/remove widget picker (strictly filtered to *enabled* plugins).
4. **Plugin Manager ("Assemble Your OS"):** Clean card grid to toggle plugins ON/OFF, reorder navigation, configure plugin-specific settings via auto-rendered forms from `settingsSchema`, and inspect per-plugin storage/record counts.
5. **Connections & Circles Manager:** Invite code/QR/link generator, pending request approval inbox, per-circle & per-module RBAC matrix, instant revoke, and active space switcher (*Mine* / *Partner [Shared]* / *Circle*).
6. **Universal Quick-Add (`+` FAB on Mobile / `Cmd+K` on Desktop):** Aggregates `quickCaptureAction` from enabled plugins only; remembers most-used capture actions for 2-tap speed.
7. **Unified Local-First Search (`Cmd+K` / Search Sheet):** Fans out across enabled plugins' `searchIndexer.searchLocal` against cached local records (zero extra Firestore reads while typing!).
8. **Design Token & Theme Engine:** Light/Dark/System mode, user-selectable subtle accent palette, density preference, `prefers-reduced-motion` support.
9. **Data Safety, Trash & Backup Center:** Unified 30-day Trash restore bin, full JSON/CSV/encrypted `.trifena.enc` export, verified round-trip import wizard, and ledger integrity diagnostics.
10. **Sync & Offline Status Bar:** Real-time connection & IndexedDB queue status indicator, conflict alert surfacing, and Undo toast controller.

---

## 4. Initial Opt-In Plugin Catalog (Detailed Feature Specs)

### 4.1 Plugin: `habits` — Habits, Routines & Connected Momentum Visualizations
- **Purpose:** Build sustainable daily/weekly routines with deep personal and grouped visual feedback—completely free of streak-shaming.
- **Core Tracking Capabilities:**
  - **Four Habit Modes:**
    1. *Binary Check-off* (*"Morning Prayer"*, *"Stretch 10m"*).
    2. *Measurable / Quantitative Targets* (*"Water: 6/8 glasses"*, *"Reading: 20/30 mins"*, *"Steps: 8,000/10,000"*) with partial-credit progress rings.
    3. *Limit / Quit Habits* (*"Zero added sugar"*, *"< 30m social scrolling"*) celebrating clean days.
    4. *Bundled Routines / Mini-Checklists* (*"Morning Routine"* = Hydrate + Stretch + Scripture).
  - **Effortless Day-by-Day Entry & Timezone-Safe Local Dates:** Every daily habit log and check-in is keyed by a plain user-local calendar date string (`localDate: "YYYY-MM-DD"`) paired with the user's IANA timezone (e.g. `"Europe/Berlin"`, `"Asia/Jakarta"`, `"Asia/Kolkata"`)—**never UTC timestamps**—so streaks, retroactive past-day logging, and connected "Together Days" heatmaps never shift across timezones or midnight boundaries. Includes 1-tap Today toggle, swipeable calendar strip for past days, and optional **per-day micro-note** (*"ran in the rain"* or *"skipped: travel"*).
  - **Flexible Cadence & Resilient Momentum Engine:** Daily, specific weekdays (e.g., Mon/Wed/Fri), X-times-per-week (any days), or custom interval. Scheduled **Rest Days** and unplanned **Grace/Skip Days** pause streak decay instead of resetting to `0`. Displays **Rolling 30-Day Consistency (%)** alongside current momentum streak, best streak, and lifetime count.
  - **Organization & Triggers:** Time-of-day anchors (*Morning*, *Afternoon*, *Evening*, *Anytime*), life-area tags (*Health*, *Faith*, *Mind*, *Work*, *Relationship*), habit-stacking cue (*"After [anchor]..."*), color tokens, and archive/pause state (retires a habit without deleting its historical graph!).
- **Personal Graphs & Visualizations (Driven by Pre-Computed Monthly `rollups` — Zero Quota Blowup):**
  - **Interactive Weekly / 14-Day Habit Matrix Grid:** Scannable rows-by-days check-off grid for quick pattern recognition and rapid multi-day toggling.
  - **Full-Year & Monthly Calendar Heatmaps:** Calm GitHub-style intensity grid for each individual habit AND overall daily routine score (12 monthly rollup reads = full year!).
  - **Consistency & Trend Line Charts:** `7D` / `30D` / `90D` / `YTD` rolling completion percentage curve + weekly/monthly total completions bar chart.
  - **Quantitative Target Progress Graphs:** Bar/area charts for measurable habits (e.g., daily pages read or minutes exercised plotted against a dashed target line).
  - **Day-of-Week & Time-of-Day Breakdown:** Reveals real behavioral patterns (*"Tue–Thu 94% vs. Saturday 61%"*; *"Morning 90% vs. Evening 68%"*).
- **Grouped & Connected Visualizations (Partner Pairs & Circles — Strictly RBAC-Scoped):**
  - **Per-Habit Sharing Granularity:** Every habit defaults to `private`, or can opt into `summary_only` (contributes only to overall daily ring/percentage) or be created/shared inside a **Connected Pair / Circle** (*"Shared Habits"* — e.g., *Evening Walk*, *Daily Scripture*, *No Phones at Dinner*) where each member checks off their own day independently.
  - **Combined "Together Days" Team Heatmap:** A shared calendar heatmap highlighting days when **everyone** in the pair/circle completed a shared habit (deep botanical highlight for *"Both completed ✨"*, subtle split-tone when 1 of 2 completed).
  - **Grouped Consistency Comparison Bars & Multi-Series Trend Overlay:** Calm side-by-side weekly/monthly consistency bars and overlaid rolling 30-day trend curves across connected members (or anonymized circle average in 3+ person groups)—framed around mutual encouragement rather than punitive leaderboards.
  - **Ambient Partner Pulse (`summary_only` safe):** Glanceable `2×1` Bento tile showing opted-in partner's daily ring + weekly consistency % + 1-tap gentle cheer/encouragement ping (*"Proud of you" / "You got this"*) without exposing private habit notes or unshared habits.
- **Dashboard Widgets:** `Today's Routine Ring (1×1 / 2×1)`, `Quick Check-in List (2×2)`, `Weekly Habit Matrix (4×1)`, `Consistency Heatmap (4×1)`, `Grouped Partner/Circle Momentum (2×2 / 4×1)`, `Partner Pulse (2×1)`.
- **Quick-Capture:** 1-tap toggle, measurable increment stepper/slider, or Grace/Skip with optional 1-line note.

### 4.2 Plugin: `tasks` — Tasks & Focus
- **Purpose:** Fast, frictionless action tracking from 1-second capture to calm daily focus.
- **Core Capabilities:**
  - **Rapid Capture with Lightweight Smart Parsing:** Inline shorthand support (e.g., `"Pay rent tomorrow !high #home"` parses due date, priority, and tag client-side with zero LLM cost).
  - **Structure:** Subtasks/checklists, 4 calm priority levels (None/Low/Medium/High), contexts/tags, recurring rules (daily/weekly/monthly/after-completion).
  - **Views:** `Inbox`, `Today` (focus cap suggestion: max 3 "Highlight" tasks), `Upcoming` (7-day agenda), and `Board` (Kanban by status or custom columns).
  - **Shared Circle Assignment:** Inside a shared circle (`contribute`/`full_edit`), tasks can be assigned to a member, claimed ("I'll grab this"), or filtered by *"Assigned to me"*.
- **Dashboard Widgets:** `Today's Top 3 Focus (2×1)`, `Task Inbox & Due Today (2×2)`.
- **Quick-Capture:** Single-line input with Enter-to-save and optional due-date pills (`Today`, `Tomorrow`, `Next Week`).

### 4.3 Plugin: `notes` — Notes & Second Brain
- **Purpose:** Calm, durable Markdown writing without Obsidian plugin fatigue or Notion mobile lag.
- **Core Capabilities:**
  - **Clean Markdown & Block-Friendly Editor:** Slash shortcuts (`/checklist`, `/callout`, `/quote`, `/table`, `/divider`), clean typographic reading mode, pinned **Scratchpad** widget for ephemeral jotting.
  - **Organization:** Personal vs. Shared **Notebooks** (each notebook carries its own sharing override!), nested tags, favorites, reusable templates (Meeting, Book Note, Travel Packing, Sermon/Study Note).
  - **Bidirectional Links:** Type `[[` to link to another Note, a Goal, or a saved Bible Verse/Quote; backlinks panel shows every connected reference automatically.
  - **Voice-to-Note Friendly Capture:** Large distraction-free dictation button leveraging native mobile keyboard/Web Speech API draft capture (works zero-cost, zero audio storage bloat—saves clean text).
  - **Time-Capsule Mode:** Optional *"Seal until date"* lock on a note (`unlockAt`) for future-self or partner letters.
- **Dashboard Widgets:** `Pinned Scratchpad (2×2)`, `Recent Notes (2×1)`, `Time-Capsule Countdown (1×1)`.
- **Quick-Capture:** Instant note/scratchpad append.

### 4.4 Plugin: `money` — Multi-Currency Money Management & Splits
- **Purpose:** Replace Monarch + Spendee + Splitwise with an accurate, calm, international-ready personal & shared financial ledger.
- **Non-Negotiable Engineering Rule — Currency-Aware Integer Minor Units ONLY:**
  - **Zero IEEE-754 floating-point currency math anywhere in code or DB — and NEVER hardcode `/ 100`.**
  - Every monetary value is stored as an integer `minorUnits` paired with ISO-4217 `currency` and an explicit ISO-4217 minor-unit exponent map (`exponent: 0` for JPY/KRW/VND, `2` for EUR/USD/INR/IDR, `3` for KWD/BHD/OMR), formatted strictly through `Intl.NumberFormat`. Example: `€12.50` → `{ minorUnits: 1250, currency: "EUR", exponent: 2 }`, `¥1,500` → `{ minorUnits: 1500, currency: "JPY", exponent: 0 }`.
  - Default primary currencies highlighted in onboarding presets & test fixtures: **`EUR`, `IDR`, `INR`, `USD`** (plus `JPY`/`KWD` edge-case unit tests).
  - Transaction dates are stored as plain local calendar strings (`localDate: "YYYY-MM-DD"`) + IANA timezone so daily spending charts and monthly rollups never drift across midnight UTC.
  - Split remainder distribution uses deterministic **largest-remainder / penny-allocation** rules so split parts ALWAYS sum exactly to the parent transaction total down to the last minor unit!
- **Core Capabilities:**
  - **Multi-Currency Wallets / Accounts:** Unlimited personal or shared wallets (`cash`, `bank`, `card`, `savings`, `investment_manual`), each denominated in its own native currency (e.g., German EUR bank, Indian INR bank, USD travel card, Shared Household EUR wallet).
  - **Transaction Types:** `expense`, `income`, `transfer` (paired cross-currency or same-currency transfer between wallets without inflating spending totals!), and `adjustment` / `reconciliation`.
  - **Frozen FX Snapshot & Display Currency Rollup:** Every transaction freezes the day's FX rate (from the shared daily `/fxRates` cache or manual override) into the user's preferred display currency so cross-currency net worth and monthly budgets roll up cleanly without ever mutating historical records.
  - **Custom Categories & Envelopes:** User-customizable categories with soft-colored icons, monthly category budgets, calm progress bars (soft amber at 80%, muted terracotta at 100% — never harsh screaming red).
  - **Recurring Bills & Subscriptions:** Track rent, utilities, and subscriptions with upcoming due reminders and 1-tap "Log due bill" confirmation.
  - **Native Shared Expense Splits & Settlement Balances:** Any expense in a shared circle (or tagged to a connected pair) supports `equal`, `exact`, `percentage`, or `shares` splits—automatically updating simplified net balances (*"Partner owes you €34.20"* or *"All settled"*) and letting you record a 1-tap Settlement transfer.
  - **Visual Trends (from pre-computed monthly rollups):** Monthly cashflow (income vs. expense), category breakdown donut/bar, daily burn rate vs. month pacing line, savings rate %, and multi-currency net worth over time.
- **Dashboard Widgets:** `Net Balance & Cashflow (2×1)`, `Monthly Budget Health (2×2)`, `Shared Settlement Pill (1×1)`, `Recent Transactions (2×2)`.
- **Quick-Capture:** Mobile-first numeric keypad sheet (amount → currency pill → category chip → wallet → optional 1-tap 50/50 split toggle → Save in < 6 seconds).

### 4.5 Plugin: `scripture` — Bible Verses, Reading Plans & Study Journal
- **Purpose:** A serene, zero-clutter scripture & reflection sanctuary—combining Lectio 365's calm negative space with granular canonical study, personal notes, and cross-module linking.
- **User-Entered, Zero-Copyright-Risk, 100% Offline Strategy:**
  - **No Embedded Third-Party Bible Texts or External Bible APIs:** Trifena does **not** fetch, bundle, or redistribute copyrighted Bible translations. This completely eliminates copyright risk, external API outages, and storage bloat—while letting every user read from **any translation or language they already love** (e.g., **RSV-2CE**, NABRE, ESV, NIV, NRSV, DRA, KJV, or non-English Bibles).
  - **Static 73-Book Canonical Reference Index (~6 KB bundled JSON):** Ships lightweight structural metadata (zero scripture prose) for the full **73-book Catholic canon** (with a user toggle for the 66-book Protestant canon or freeform wisdom quotes): Book name, canonical section, exact chapter count per book, and verse count per chapter.
  - **Granular Structured Entry Experience:** Every field is fast, clean, and guided so entering a passage takes seconds:
    1. **Book Selector:** Searchable picker grouped by section (Pentateuch, Historical, Wisdom & Deuterocanonical — *Tobit, Judith, Wisdom, Sirach, Baruch, 1–2 Maccabees*, Prophets, Gospels, Epistles, Revelation).
    2. **Chapter Picker:** Auto-bounded to that book's valid chapter numbers (e.g., `1–51` for Sirach), with soft override if an edition differs.
    3. **Verse / Verse Range Picker:** Single verse (`v. 4`) or range (`v. 1–6`), auto-bounded to that chapter's verse count (with soft override).
    4. **Translation Label Pill:** User-selectable metadata tag (`RSV-2CE`, `NABRE`, `ESV`, `NIV`, `NRSV`, `DRA`, `WEB-C`, `KJV`, or custom text) noting which edition the user read from.
    5. **Verse / Quote Text (Optional):** Clean distraction-free box where the user enters the exact verse/excerpt they want to keep—or leaves blank to log reference + reflection only.
    6. **Reflections, Highlights & Study Notes:** Markdown reflection, calm color accents, theme/mood tags, topical/cross-reference codes (e.g., `Rom 8:28 ↔ Gen 50:20`), and 1-tap linking to Journal / Notes / Goals.
  - **Optional External Reader Deep Link:** Users may optionally configure a subtle *"Read externally ↗"* link pattern to open a reference in their preferred web/mobile Bible app while keeping all study notes and reflections inside Trifena.
- **Core Capabilities:**
  - **Personal Daily Verse / Quote Card:** Clean editorial typography card on the Bento dashboard rotating calmly through the user's **own saved verse/quote library** (filterable by theme/mood, favorites, or a pinned *"Verse of the Week"*).
  - **Curated Collections by Mood / Theme:** Organize saved verses and reflections into themes (*Peace*, *Gratitude*, *Wisdom*, *Strength*, *Marriage / Partnership*, *Stewardship*).
  - **Structured Reading Plans (73-Book & 66-Book):** Granular Book → Chapter → Verse progress tracker (e.g., *Catholic 73-Book Bible in a Year*, *Gospels in 60 Days*, *Psalms & Sirach*, or custom plan) with shame-free pacing (*"Catch up cleanly"* without red overdue guilt) while users read from their own physical or preferred digital Bible.
  - **Verse-to-Reflection Linking:** 1-tap *"Link to Journal / Note"* connects a saved verse entry cleanly via bidirectional backlinks (*"Show every reflection I wrote on Sirach or 'Patience'"*).
- **Dashboard Widgets:** `Personal Daily Verse / Quote Card (2×1 / 4×1)`, `Reading Plan Progress (1×1 / 2×1)`.
- **Quick-Capture:** Structured Book → Chapter → Verse → Translation Tag → optional Verse Text + Reflection sheet.

### 4.6 Plugin: `analytics` — Unified Analytics & Insights Hub
- **Purpose:** One calm, truthful observatory that automatically reflects *only* what you have enabled.
- **Core Capabilities:**
  - **Zero-Coupling Dynamic Discovery:** Queries `PluginRegistry.getEnabled().filter(p => p.analyticsProvider)` — if you disable Money, zero finance tiles or tabs appear.
  - **Customizable KPI Ribbon:** Pin 3–6 KPI tiles from any enabled plugin (e.g., *30-Day Habit Consistency*, *Monthly Savings Rate*, *Tasks Completed*, *Reading Plan %*).
  - **Unified Date-Range Switcher:** `7D` / `30D` / `90D` / `YTD` / `Custom`.
  - **Streak vs. Consistency Toggle:** Switch views cleanly between momentum streaks and rolling percentage consistency.
  - **Personal vs. Shared Comparison Toggle:** Only active inside shared circles where members granted at least `summary_only` scope (e.g., side-by-side household spending trend or partner accountability consistency).
  - **Local Cross-Module Correlation Experiments:** Opt-in client-side Spearman/Pearson correlation cards computed over normalized `NormalizedTimeSeries` arrays (minimum 14 paired days required to prevent noisy bogus claims), e.g., *Mood vs. Routine Adherence*, *Dining Spend vs. Sleep/Evening Routine*.
  - **Sunday Automated Digest:** Pulls `getWeeklyDigestSummary()` from every enabled plugin into one scannable weekly summary card.
- **Dashboard Widgets:** `KPI Trio Tile (4×1)`, `Cross-Module Insight Card (2×1)`.

### 4.7 Plugin: `goals` — Goals & Milestones
- **Purpose:** Connect long-term direction to everyday actions without manual double-entry.
- **Core Capabilities:**
  - **Time Horizons:** Quarterly, Yearly, Multi-Year, or Open-Ended wishlists/milestones.
  - **Live Automatic Linking (via Core Registry Contracts):**
    - Link a Goal to a **Money savings wallet/category** (e.g., *"Japan Trip Fund: €2,100 / €4,000"* updates automatically).
    - Link a Goal to **Habits** (e.g., *"Run 150 sessions this year"*).
    - Link a Goal to **Tasks** (milestone checklist completion %).
  - **Shared Goals & Wishlists:** Perfect for couples/circles (*"Emergency Fund"*, *"Home Move Checklist"*, *"Shared Bucket List"*).
- **Dashboard Widgets:** `Active Goal Progress Bars (2×1 / 2×2)`.

### 4.8 Plugin: `journal` — Mood, Journal & Daily Check-in
- **Purpose:** Ultra-low-friction emotional awareness and quiet daily reflection.
- **Core Capabilities:**
  - **10-Second Daily Check-In:** 1 tap for Mood/Energy state (5 calm tactile states) + optional 1–3 context tags (*Rested*, *Focused*, *Grateful*, *Stressed*, *Social*) + optional 1-line highlight.
  - **Gratitude & Reflection Prompts:** Optional gentle prompts (Morning intention / Evening gratitude), easily skipped or customized.
  - **Weekly Reflection Wizard:** Pairs cleanly with the Sunday Digest; supports optional **Blind-Reveal Shared Question** for connected partners (each answers privately; both reveal together once submitted).
  - **Strict Privacy Default:** Always `private` unless the user explicitly publishes a specific shared check-in or `summary_only` mood pulse.
- **Dashboard Widgets:** `10-Second Check-In Pill (2×1)`, `Mood Rhythm Sparkline (2×1)`.

---

## 5. Future Plugin Pipeline (Phase 3+ / Extensibility Proof)

Because every capability follows `TrifenaPluginManifest`, these future plugins drop into `src/plugins/<id>/` with **zero Core Shell rewrites**:

| Future Plugin | Primary Value | Natural Sharing Mode |
|---|---|---|
| **`countdowns`** (Shared Calendar & Milestones) | Anniversaries, trips, bill dates, shared date-night planner | Shared circle (`view_only` / `full_edit`) |
| **`media`** (Reading, Books & Media Tracker) | Books, articles, podcasts, courses with highlights & ratings | `view_only` recommendations & shared reading lists |
| **`fitness`** (Workout & Movement Log) | Strength/cardio sessions, personal records, body recovery notes | `summary_only` accountability |
| **`capsules`** (Gratitude & Memory Archive) | Dedicated milestone timeline, shared anniversary memories, yearly highlights | Shared couple/family circle |
| **`decisions`** (Decision Journal) | Record high-stakes decisions, assumptions, expected outcomes + 6-month review prompt | Private (or shared for joint life decisions) |
| **`routines_care`** (Medication, Skincare & Care Checklists) | Morning/evening AM-PM care step checklists, refill reminders | Private (or family caregiver `view_only`) |

---

## 6. Data Isolation & Soft-State Lifecycle Rule

A foundational promise of Trifena is **reversibility without data loss**:

| Action | UI / Navigation / Widgets / Analytics | Firestore Listeners | Underlying Database Records | Export / Backup Behavior |
|---|---|---|---|---|
| **Plugin Enabled (`ON`)** | Routes, pinned tabs, Quick-Add action, Dashboard widgets, Analytics tiles, and Search results appear immediately. | Active route listeners attach on demand. | Read/write active in user/circle collections. | Included in full JSON & CSV exports. |
| **Plugin Disabled (`OFF`)** | **Immediately hidden** across sidebar, mobile bottom nav, dashboard canvas, Command Palette, Search, and Analytics Hub. Layout positions are remembered in `moduleConfigs` for seamless restore. | **Immediately unsubscribed** (0 reads/writes, 0 bundle loaded on next visit). | **100% preserved untouched** in Firestore & IndexedDB. | Included in full JSON backup under `"archivedModules"` toggle (default included so nothing is ever lost). |
| **Plugin Re-Enabled (`ON`)** | Restores prior records, settings, and saved widget layout cleanly; runs any pending `migrationHooks` if `schemaVersion` advanced while disabled. | Re-attaches normally. | Seamlessly resumed. | Included normally. |
| **Explicit Purge ("Delete Module Data")** | Available only inside **Settings → Data Management → Dangerous Zone** with explicit typed confirmation + prompt to export backup first. | Unsubscribed. | Soft-deletes module records (`deletedAt` + 30-day Trash window) before permanent purge. | Excluded once purged. |
