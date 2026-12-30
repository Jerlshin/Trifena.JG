# 04 — The Core Integration Fabric, Hyper-Customizability & Design Grammar

> **The Central Architectural Question:** *How can Trifena hold 16+ life modules plus unlimited user-created Micro-Modules — while remaining 0% bloated for a 2-module minimalist, 0% plugin-to-plugin coupled (`depcruise` enforced), and unmistakably coherent across every screen?*  
> **Answer:** Move *integration, taxonomy, timeline, capture, automation, and visual grammar* into a lean, rock-solid **Core Platform Fabric**, so plugins remain small, isolated, pure domain instruments.

---

## 1. Architecture Overview: The Core Platform Fabric

```mermaid
flowchart TB
    subgraph Shell["Core Shell (< 160 KB gzip eager)"]
        Router["Deep-Link Router + Inspector"]
        Space["Space & RBAC Engine (Solo / Circle / Grant)"]
        Scenes["Context Modes (Scenes) + Bento Engine"]
        Omnibox["Universal Omnibox & Intent Router"]
        Bus["Local Event & Automation Bus"]
        Graph["Unified URI & Backlink Graph (IndexedDB Cache)"]
        River["The River (Timeline Projection Engine)"]
        Tax["Universal Taxonomy (Life Areas & Tags)"]
    end

    subgraph Contracts["Strict Typed Registry Contracts (src/core/plugins/types.ts)"]
        C1["route / widgets (config) / subFeatures"]
        C2["captureMatchers / quickCapture"]
        C3["timelineProvider / linkResolver"]
        C4["analyticsProvider / goalMetricProvider"]
        C5["eventHooks / export / import / migrations"]
    end

    subgraph Plugins["Strictly Isolated Lazy Plugins (0 cross-plugin imports)"]
        P1["Tier 1: Habits, Tasks, Notes, Money, Scripture, Goals, Journal, Insights"]
        P2["Tier 2: Rhythm, Body, People, Travel, Home, Library, Decisions, Hearth"]
        P3["Forge Runtime: User-Created Micro-Modules (JSON manifests)"]
    end

    subgraph Storage["Repository Boundary (src/core/data/)"]
        FS["Firestore Adapter (Spark + Persistent Cache)"]
        IDB["Local IndexedDB Secondary Index (Search / Backlinks / Drafts)"]
        MEM["In-Memory Adapter (Deterministic Vitest)"]
    end

    Shell --> Contracts
    Contracts --> Plugins
    Shell --> Storage
    Plugins -. "Never import sibling plugins" .-> Contracts
```

**Non-Negotiable Rule Preserved:** `dependency-cruiser` continues to forbid `src/plugins/A` from importing `src/plugins/B`. Even **Trifena Forge** micro-modules talk *only* through `Contracts`. Disabling any plugin cleanly detaches its routes, widgets, capture matchers, timeline projections, event subscriptions, and analytics series with **zero broken references** and **zero deleted data**.

---

## 2. The Seven Core Platform Integration Primitives

### 2.1 Primitive 1 — Canonical URIs & Bidirectional Backlink Graph (`src/core/links/`)
v1's `core/links/graph.ts` only matches exact case-sensitive titles inside the currently mounted 50-item `session.index`. v2 upgrades this into a true **Life Graph**:

- **Canonical Entity URI:** `trifena://<spaceRoot>/<pluginId>/<entityType>/<id>`  
  *(e.g., `trifena://users/u1/scripture/items/abc`, `trifena://users/u1/journal/items/2026-10-14`, `trifena://circles/c1/money/tx/tx_99`, `trifena://users/u1/custom_coffee/items/k1`).*
- **Typed Link Edge Schema:**
  ```ts
  export type LinkRelation =
    | 'references'    // generic [[wikilink]]
    | 'supports'      // note/task/habit -> goal
    | 'part_of'       // expense/note/task -> travel trip or project
    | 'about_person'  // journal/note/prayer/gift -> people entry
    | 'inspired_by';  // journal/goal -> scripture verse or library book

  export interface EntityLink {
    targetUri: string;
    targetPlugin: string;
    targetId: string;
    label: string;         // cached display title (survives disabled target plugin!)
    relation: LinkRelation;
    snippet?: string;      // <= 120-char surrounding context for backlink cards
  }
  ```
- **Local IndexedDB Backlink & Search Index (`src/core/index/`):**
  - Instead of adding extra Firestore collections or reads, a tiny local IndexedDB store (`trifena_local_index_<uid>`) updates incrementally whenever any repository read/write completes.
  - Provides **instant (< 5 ms) fuzzy search** and **bidirectional backlinks** across *all* enabled modules (including `standalone` modules like `journal` and `money`, and collections beyond 50 items) at **0 extra Firestore reads**.
- **Privacy-Safe Resolution:** Links never leak across space boundaries. If a linked target's plugin is currently toggled OFF or its permission is `private`, the link renders gracefully as a muted non-clickable chip (`[Archived/Hidden reference]`) — never exposing private titles or throwing errors.

### 2.2 Primitive 2 — Unified Life Stream Projection (`timelineProvider`)
Any module can project dated moments onto **The River**, **Rhythm Calendar**, and **Story Mode** by implementing one pure method:

```ts
export interface TimelineEvent {
  id: string;
  uri: string;
  pluginId: string;
  date: LocalDateString;      // YYYY-MM-DD (timezone-safe!)
  endDate?: LocalDateString;  // multi-day trips, milestones
  timeOfDay?: 'morning' | 'afternoon' | 'evening' | 'all_day';
  kind: 'log' | 'milestone' | 'schedule' | 'memory' | 'finance' | 'reflection';
  title: string;
  subtitle?: string;
  areaId?: string;
  tags?: string[];
  accentTone?: 'accent' | 'positive' | 'warning' | 'shared' | 'neutral';
  /** Optional inline quick-action (e.g., "Mark Done", "Open Capsule", "Pay Bill") */
  quickActionId?: string;
}

export interface PluginTimelineProvider {
  projectTimeline(context: SpaceContext, range: DateRange): Promise<TimelineEvent[]>;
}
```
- **Quota Discipline:** `projectTimeline` reads exclusively from existing monthly rollups (`habitRollups`, `journalRollups`, `ledgerMonths`, `bodyRollups`) or bounded dated items already cached — never unbounded collection scans.

### 2.3 Primitive 3 — Universal Life Areas & Normalized Tags (`src/core/taxonomy/`)
Today, `habits` has a free-text `area: string`, `notes`/`tasks`/`scripture`/`journal` have raw unnormalized `tags: string[]`, and `money` has hardcoded `category: string`. None of them connect.

- **Life Areas (Stored in `UserPreferences`):** 6 calm default areas (100% editable, renamable, reorderable, or hideable):
  `Health & Body` · `Faith & Inner Life` · `Finances` · `Relationships & Us` · `Home & Logistics` · `Work & Growth`
- **Unified Tag Normalization:** Shared `<TagInput />` component enforces lowercase trimmed slugs (`#lisbon-2026`), offers cross-module tag autocomplete from the local index, and enables **Global Area / Tag Lenses** (click `#lisbon-2026` anywhere to see every linked Expense, Note, Task, Itinerary Day, and Journal Reflection in one focused Inspector or River view!).

### 2.4 Primitive 4 — Declarative Local Automation & Trigger Bus (`src/core/automations/`)
A zero-server, 100% deterministic client-side rule engine (`< 4 KB` gzipped):

```ts
export type CoreEventType =
  | 'record.created' | 'record.completed' | 'habit.routine_finished'
  | 'goal.reached' | 'journal.checkin_saved' | 'trip.phase_changed'
  | 'capsule.unlocked' | 'scene.changed' | 'session.first_open_today';

export interface LocalAutomationRule {
  id: string;
  name: string;
  enabled: boolean;
  trigger: { event: CoreEventType; pluginId?: string; filter?: Record<string, unknown> };
  conditions: Array<{ field: string; op: 'eq' | 'lte' | 'gte' | 'contains'; value: unknown }>;
  action:
    | { type: 'prompt_capture'; targetPlugin: string; prefill?: Record<string, unknown> }
    | { type: 'suggest_scene'; sceneId: string }
    | { type: 'suggest_low_battery_mode' }
    | { type: 'create_item'; targetPlugin: string; template: Record<string, unknown> }
    | { type: 'show_calm_card'; title: string; body: string; ctaRoute?: string };
  cooldown: 'once_per_day' | 'once_per_item' | 'always';
}
```
- **Safety Guarantees:**
  - **Strict Loop Guard:** Max cascade depth = `2`, plus per-rule `cooldown` idempotency keys stored in `localStorage` so a rule can never spam writes or infinite-loop.
  - **Consent-First Actions:** By default, cross-module actions surface as a gentle **1-tap Suggestion Card / Toast** (*"Morning Routine done — log your 10s check-in?"* or *"Energy looks low — switch to Low-Battery Mode?"*) unless the user explicitly enables silent auto-create.
  - **Zero Server Crons:** Date-based triggers (`trip.phase_changed`, `capsule.unlocked`, `warranty_expiring`) evaluate lazily on `session.first_open_today`.

### 2.5 Primitive 5 — Universal Quick-Capture Omnibox & Intent Router (`src/core/capture/`)
Replaces v1's slow multi-tab modal with a **2-millisecond synchronous intent router**:

```ts
export interface CaptureCandidate {
  pluginId: string;
  actionId: string;
  confidence: number; // 0.0 - 1.0
  previewTitle: string;
  previewChips: Array<{ label: string; tone?: 'accent' | 'shared' | 'warning' }>;
  parsedPayload: Record<string, unknown>;
}

export interface PluginCaptureMatcher {
  /** Synchronous, pure, zero-dependency scorer bundled cleanly in manifest metadata */
  scoreInput(raw: string, ctx: { today: LocalDateString; currency: string; spaceType: 'personal' | 'circle' }): CaptureCandidate | null;
  /** Lazy-loaded only when the user confirms commit */
  lazyCommit: () => Promise<(ctx: SpaceContext, parsed: Record<string, unknown>) => Promise<void>>;
}
```
- **How It Works:** Typing `"€18.50 ramen #food split"` runs every *enabled* plugin's `scoreInput` synchronously. `money` scores `0.95`, `tasks` scores `0.35`, `notes` scores `0.20`. The Omnibox renders the winning live chip preview (`Money · Expense · €18.50 · Eating out · Split`), lets you hit `Enter` immediately, or press `Tab` / tap a pill to switch to `Task` or `Note`.
- **Zero Listener Fan-Out:** Opening Quick Capture does **not** trigger `Spaces.tsx`'s `mode = 'full'` listener storm; it reads only from local metadata and lazy-commits directly to the winning plugin's repository path!

### 2.6 Primitive 6 — Deep-Linkable Routes & Unified Inspector Drawer (`src/core/navigation/`)
- **Route Grammar:**
  - `/` (Dashboard — active Scene)
  - `/river` (Unified Life Timeline & Story Mode)
  - `/scene/$sceneId` (Direct Scene deep link — powers NFC stickers & bookmarks!)
  - `/p/$pluginId` · `/p/$pluginId/$tab` · `/p/$pluginId/item/$itemId`
  - `/connections`, `/plugins`, `/forge`, `/settings/$tab`
- **Unified Inspector Surface:**
  - On **Desktop (`≥ 1024px`)**: Clicking a linked item, timeline event, search result, or transaction slides in a crisp `420px` **Right Inspector Drawer** without destroying the underlying page or scroll position (plus an `Expand to full page ↗` button).
  - On **Mobile (`< 768px`)**: The exact same component renders seamlessly inside the velocity-dismissible **Bottom Sheet**.

### 2.7 Primitive 7 — Upgraded `TrifenaPluginManifest` v2 Contract
Adding strictly optional fields preserves 100% backward compatibility with all 8 v1 plugins:

```ts
export interface SubFeatureFlag {
  key: string;
  label: string;
  description: string;
  defaultEnabled: boolean;
}

export interface TrifenaPluginManifestV2<TSettings = Record<string, unknown>>
  extends TrifenaPluginManifest<TSettings> {
  /** Granular sub-features toggleable inside this module without disabling the module */
  subFeatures?: readonly SubFeatureFlag[];
  /** Default Life Area affinity for balance radar & filtering */
  defaultAreaId?: string;
  /** Lightweight synchronous omnibox parser */
  captureMatcher?: PluginCaptureMatcher;
  /** Projects dated events onto The River & Rhythm calendar */
  timelineProvider?: PluginTimelineProvider;
  /** Resolves deep-link URIs for the Right Inspector / Bottom Sheet */
  lazyInspectorComponent?: () => Promise<{ default: ComponentType<{ itemId: string; context: SpaceContext; onClose: () => void }> }>;
  /** Optional redacted summary slicer for future opt-in BYOK AI */
  redactedContextProvider?: (context: SpaceContext, range: DateRange) => Promise<Record<string, unknown>>;
  /** Sharing tier used by generalized Firestore Rules */
  sharingTier: 'personal_only' | 'circle_and_grant' | 'circle_only' | 'derived';
}
```

---

## 3. The Hyper-Customizability Matrix (Granular Power, Zero Configuration Tax)

Trifena v2 gives users **7 independent layers of control**, yet hides every knob until the user wants it:

| Customization Layer | What Users Can Tailor | Concrete Examples | Stored Where |
|---|---|---|---|
| **1. Module Layer** | Enable / disable any Tier 1, Tier 2, or Forge module (non-destructive soft-state) | Minimalist runs `Habits + Notes` (2); Power user runs 12 modules + 3 Forge micro-modules | `users/{uid}/moduleConfigs/{id}` |
| **2. Sub-Feature Layer** *(NEW)* | Hide unused tabs, fields, or mechanics *inside* an enabled module | Inside **Money**, turn OFF `Splits` & `Multi-Currency FX` for ultra-clean single-currency budgeting. Inside **Notes**, turn OFF `Time Capsules`. Inside **Journal**, turn OFF `Gratitude` or `Energy`. Inside **Scripture**, turn ON `Prayer List` & `Verse Memory`. | `moduleConfigs/{id}.settings.features` |
| **3. Context Scenes Layer** *(NEW)* | Craft named Dashboard Scenes with distinct widgets, density, accent & quick actions | *Morning Sanctuary*, *Deep Work*, *Travel Mode*, *Sunday Review*, *Couple Night* — switch in 1 tap or time-of-day suggestion | `UserPreferences.scenes[]` |
| **4. Widget Instance Layer** *(NEW)* | Place multiple configured instances of any widget at `1x1`, `2x1`, `2x2`, `4x1`, `4x2` | Two Habit widgets: *"Morning Ritual"* + *"Evening Wind-Down"*; two Money widgets: *"Tokyo Cash JPY"* + *"Dining Budget"* | `BentoWidgetPlacement.config` |
| **5. Navigation & Capture Layer** | True customizable mobile bottom bar (`Home` + pinned modules + `More`), drag-ordered sidebar groups, default `+` Omnibox quick-actions | Pin `Money`, `Tasks`, `Hearth` to phone thumb-zone; group sidebar into *Daily* / *Growth* / *Shared* | `UserPreferences.navigation` |
| **6. Visual Comfort & Density Layer** | Light / Dark / System; 6 curated calm accents; **Surface Style** (*Linen & Ink* warm editorial vs. *Studio Glass* crisp architectural); Density (`Spacious / Balanced / Compact`); Font scale (`95%–115%`); Serif vs. Sans reading toggle | Spacious `Newsreader` serif on iPad for evening reading; Compact `Plus Jakarta Sans` on laptop for Money & Tasks | `UserPreferences.appearance` |
| **7. Relational & Privacy Layer** | Named sharing recipes (*Spouse*, *Accountability Buddy*, *Travel Group*, *Household*), per-module RBAC, automatic `summary_only` publishing, per-item privacy locks | Share *Hearth + Travel + Money Splits* at `full_edit`, *Habits* at `summary_only`, while keeping *Personal Money + Journal + Decisions* cryptographically private | `memberships` / `grants` + `UserPreferences.sharingPresets` |

### The Progressive Disclosure Ladder (How Minimalism & Power Coexist)

- **Day 1 (First 60 Seconds — Zero Jargon):**
  - Pick 1 of 5 warm starter presets (including *"Just 2 essentials"*), pick currency + Light/Dark + Accent.
  - Lands on a serene **Single Default Dashboard** with smart pre-pinned mobile tabs. **Zero mention** of Scenes, Automations, Sub-Feature Flags, or Forge!
- **Week 2 (Natural Discovery):**
  - Contextual inline affordances appear only where relevant: tapping `Customize canvas` gently shows `Save as a Scene`; clicking a module's `⋯` menu reveals `Customize this module` (Sub-Feature Toggles); checking off a Routine invites *"Want this to open your 10s check-in next time?"* (1-tap Local Automation).
- **Month 2+ (Effortless Mastery):**
  - User organically shapes Scenes (*Morning / Work / Weekend*), toggles on `Travel` before a holiday, or builds their first custom **Forge Micro-Module** (*"Espresso Dial-In"* or *"Plant Care"*) right from Plugin Manager — without ever staring at a Notion-style settings wall on Day 1.

---

## 4. Platform-Wide Design & Interaction Consistency Spec ("Linen & Ink" v2)

Every existing and future module MUST conform to this shared grammar so switching from `Money` to `Body` to `Travel` to a custom `Forge` micro-module feels like moving between rooms of the exact same architect-designed house.

### 4.1 Visual Hierarchy & Button Grammar (Fixing v1's "Gray Pill Soup")
Replace v1's single `.action` style with **4 clear semantic button tiers**:
1. **Primary Filled (`.btn-primary`):** Solid `--accent` background, `--text-on-accent`. **Strictly max 1 per viewport / sheet** (e.g., `New entry`, `Save`).
2. **Soft Tonal (`.btn-tonal`):** `--accent-soft` fill, `--accent` text. Used for active filters, key contextual helpers (`Pay`, `Open letter`, `Sync`).
3. **Quiet Ghost (`.btn-ghost`):** Transparent until hover (`--bg-surface-hover`), `--text-secondary`. Used for row-level tools (`Edit`, `Restore`, `Step back`, `More ⋯`) so lists breathe visually instead of screaming with 15 gray boxes.
4. **Danger Tonal (`.btn-danger`):** `--status-danger-bg` + `--status-danger` text — strictly reserved for Trash purge, disconnect, and irreversible confirmations.

### 4.2 Standardized Module Page Anatomy
Every plugin route follows one serene vertical rhythm:
1. **Context Eyebrow:** Space pill (`Mine · Private` or indigo `Our Home · Circle`) + local date + optional active Life Area badge.
2. **Editorial Header Row:** Display serif `<h1>` (`Newsreader`, tight tracking) + single Primary CTA + quiet `⋯` **Module Options Menu** (Sub-Feature Toggles, Export CSV, Module Help).
3. **Pill Segmented Tabs:** Max 4–5 calm tabs (horizontally scrollable on 390px phone, synced to URL `$tab`, hiding any tab disabled via Sub-Feature Toggles!).
4. **Content Surface:** `16px` hairline-bordered `.panel` cards (`1px solid var(--border-subtle)`), generous breathing room (`--inset`), **mandatory `tabular-nums`** on every metric/currency/date (fixing v1's `.hero` and `.stat strong` bug!).
5. **Contextual Empty State:** Warm custom hairline SVG illustration + 1 human sentence + 1 primary starter CTA (never empty tables or raw code labels).

### 4.3 Motion Physics, Skeletons & Accessibility
- **Unified Motion Engine:** Remove `domMax` from `Tabs` (`Surface.tsx:4`); run the entire app on lightweight `domAnimation` + CSS GPU transforms (`transform`, `opacity`), reclaiming ~12–15 KB gzipped.
- **Tactile Choreography:**
  - *Sheets & Inspector:* `AnimatePresence` with 220ms calm spring entry (`damping: 30, stiffness: 410`) and 160ms crisp exit; swipe-down velocity dismiss on mobile; keyboard `Esc` close on desktop.
  - *Micro-Feedback:* Habit ring fill (`200ms` spring), subtle checkmark stroke draw, gentle 5-second Undo toast on every destructive/archive action.
  - *Reduced Motion:* `@media (prefers-reduced-motion: reduce)` immediately switches all springs to instant opacity transitions.
- **Deterministic CLS = 0 Skeletons:** Every Bento widget size (`1x1`, `2x1`, `2x2`, `4x1`, `4x2`) reserves an exact minimum skeleton height while lazy-loading its chunk so nothing ever jumps.

### 4.4 Device-Native Gesture & Keyboard Vocabulary

| Platform | Interaction Grammar |
|---|---|
| **Mobile PWA (`< 768px`)** | • **Thumb-zone bottom bar:** `Home` + 2–3 pinned modules + raised central `+` Omnibox FAB + `More` drawer.<br>• **Swipe gestures (with accessible button fallbacks):** Swipe-right on Task/Habit row → complete; swipe-left → Grace Day / Snooze.<br>• **Keyboard-docked sheets:** All capture sheets listen to `window.visualViewport` and pin their primary Save button cleanly right above the iOS/Android keyboard.<br>• **Minimum `44×44px`** touch targets everywhere + safe-area insets (`env(safe-area-inset-*)`). |
| **Tablet (`768px – 1023px`)** | • Collapsible `64px` icon rail + 2-column Bento grid.<br>• Master-detail split panes (`38% / 62%`) inside Notes, Scripture, Money Activity, People, Travel, and Library. |
| **Desktop (`≥ 1024px`)** | • `Cmd/Ctrl+K` Universal Omnibox & Search.<br>• `N` Instant Quick Capture (respects current module or Omnibox).<br>• `G` then `D / R / H / T / N / M / S / J` (Go to Dashboard / River / Habits / Tasks / Notes / Money / Scripture / Journal).<br>• `1`–`5` Instant Scene switch (when no input focused).<br>• `J / K` list navigation + `Enter` opens Right Inspector Drawer + `Esc` closes + `?` opens keyboard cheat sheet. |

### 4.5 Unmistakable Space Scoping (Zero Privacy Anxiety)
Privacy confidence is visual first, cryptographic second:
- **Solo (`Mine · Private`):** Warm Alabaster `--bg-canvas` (`#F7F5F0` / `#141311`), neutral lock indicator in the Space Switcher.
- **Shared Circle (`Our Home · Circle`):** Crisp **2px top indigo accent rim** (`--status-shared`) across the sticky header + persistent calm indigo context bar (`Our Home · Circle · Money: Full edit · [Return to Mine]`).
- **Cross-User Grant (`Viewing Alex's shared space`):** Indigo banner explicitly naming active read scope (`Habits: Totals only · Scripture: View only`), cleanly hiding all edit buttons.
- **Scoped Creation Pill:** Every Omnibox capture sheet and New Item drawer renders an unmistakable scope chip right next to the Submit button (`🔒 Saving privately to Mine` vs. `👥 Saving to Our Home · Circle`), with a 1-tap toggle to switch destination space *before* committing.
