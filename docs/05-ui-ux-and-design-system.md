# 05 — UI/UX Craft & Adaptive Design System

> **Design North Star:** *Calm as a crafted paper journal. Fast as Linear. Modular as Apple Widgets. Private as a vault.*  
> Trifena must never look like a generic SaaS admin panel, a crowded spreadsheet, or a hyper-stimulating social app.

---

## 1. Visual Identity: Approved Default Direction

**Approved Default:** **Direction A — "Linen & Ink" (Warm Tactile Minimalism)** with Light/Dark/System mode and 4 subtle user-selectable accents. Direction B is retained below as a documented design reference.

### Direction A (Approved Default): **"Linen & Ink" — Warm Tactile Minimalism**
- **Personality:** Quiet luxury, editorial warmth, organic calm—inspired by high-craft print notebooks, *Lectio 365*'s negative space, *Apple Journal*'s intimacy, and *Linear*'s crisp spatial discipline.
- **Why Recommended for Trifena:** A personal & couples life-OS holds deeply human things—morning scripture, daily reflections, intimate household budgets, personal struggles with habits. Cold blue-grey enterprise templates feel sterile at 7:00 AM or 10:30 PM; warm tactile surfaces invite calm daily return without visual fatigue.
- **Surfaces:**
  - *Light Mode:* Warm Alabaster canvas (`#F7F5F0`), Pure Paper cards (`#FFFFFF`), Soft Sand elevated chips (`#EFECE4`), Hairline Stone borders (`#E4DFD5`).
  - *Dark Mode:* Deep Warm Charcoal (`#141311`), Smoked Espresso cards (`#1C1A17`), Muted Umber hover/chips (`#26231F`), Subtle Warm Border (`#302C26`). *(Never harsh pure `#000000` + `#FFFFFF` glare!)*
- **Typography Pairing:**
  - *Display / Editorial Quotes & Scripture:* **`Newsreader`** (variable optical serif — breathtaking for Daily Verse cards, Journal headers, and Sunday Digest headlines).
  - *UI / Body / Navigation:* **`Plus Jakarta Sans`** or **`Inter`** (clean humanist clarity at 13–16px).
  - *Numbers / Money / Metrics / Codes:* **`JetBrains Mono`** or Inter with mandatory `font-variant-numeric: tabular-nums` so currency columns and habit percentages align crisply.

### Direction B (Alternative): **"Studio Glass" — Crisp Editorial Precision Bento**
- **Personality:** Architectural clarity, sleek modern tech craft—inspired by *Raycast*, *Notion Calendar (Cron)*, and macOS/iPadOS Bento glass precision.
- **Surfaces:**
  - *Light Mode:* Cool Porcelain canvas (`#F5F7FA`), Crisp White cards (`#FFFFFF`), Frosted Mist overlays (`rgba(255,255,255,0.78)` with subtle `backdrop-filter: blur(12px)`), Precision Hairline (`#E2E8F0`).
  - *Dark Mode:* Deep Obsidian (`#0B0D12`), Graphite Bento surfaces (`#131720`), Translucent Slate glass overlays (`rgba(19,23,32,0.82)`), Crisp 1px Rim (`#232938`).
- **Typography Pairing:**
  - *Display & UI:* **`Geist Sans`** (or `Inter`) across headings and controls for razor-sharp uniformity.
  - *Monospace / Finance:* **`Geist Mono`** (`tabular-nums`).

---

## 2. Design Token Architecture (CSS Custom Properties)

Regardless of Direction A or B, all styling runs exclusively through semantic design tokens so Light/Dark mode and user-selectable accent themes switch instantaneously with zero layout shift.

### 2.1 Color Token System (Direction A "Linen & Ink" Reference)

```css
:root[data-theme="light"] {
  --bg-canvas:          #F7F5F0;
  --bg-surface:         #FFFFFF;
  --bg-surface-subtle:  #EFECE4;
  --bg-surface-hover:   #EAE5DA;

  --text-primary:       #1C1917; /* Contrast ≥ 14:1 on white */
  --text-secondary:     #57534E; /* Contrast ≥ 6.8:1 on white (WCAG AA+) */
  --text-muted:         #78716C; /* Contrast ≥ 4.6:1 on white */

  --border-subtle:      #E6E1D6;
  --border-strong:      #D1C9BA;

  /* Semantic Status (Muted, Calm — NEVER harsh neon red/green) */
  --status-positive:    #2F6F4E; /* Botanical Sage Green */
  --status-positive-bg: #E9F3ED;
  --status-warning:     #B4690E; /* Warm Ochre Amber */
  --status-warning-bg:  #FDF3E4;
  --status-danger:      #B54436; /* Muted Terracotta */
  --status-danger-bg:   #FCECE9;
  --status-shared:      #4A5D8F; /* Calm Indigo — signals Shared Circle scope! */
  --status-shared-bg:   #EDF1FA;
}

:root[data-theme="dark"] {
  --bg-canvas:          #141311;
  --bg-surface:         #1C1A17;
  --bg-surface-subtle:  #25221E;
  --bg-surface-hover:   #2E2A25;

  --text-primary:       #F2EFE9;
  --text-secondary:     #B5AEA3;
  --text-muted:         #8C857B;

  --border-subtle:      #2C2823;
  --border-strong:      #3E3831;

  --status-positive:    #63B387;
  --status-positive-bg: #182920;
  --status-warning:     #E3A04B;
  --status-warning-bg:  #2B2113;
  --status-danger:      #E07466;
  --status-danger-bg:   #2E1A18;
  --status-shared:      #8AA1DE;
  --status-shared-bg:   #192030;
}
```

### 2.2 User-Selectable Subtle Accent Palettes (4 Curated Options)
Users choose one gentle personal accent (applied to primary CTA buttons, active focus rings, and progress rings—never overpowering the calm neutral canvas):
1. **Forest Sage** (`#3B7A57` / dark `#68B68A`) — default calm botanical tone.
2. **Warm Clay** (`#B65C41` / dark `#DE866B`) — earthy terracotta warmth.
3. **Dusk Slate** (`#435E8C` / dark `#7D9ED6`) — editorial ink blue.
4. **Muted Plum** (`#744C6D` / dark `#B789AE`) — quiet evening accent.

### 2.3 Spacing, Radii, Elevation & Motion Tokens
- **Spacing Scale (4px base):** `4, 8, 12, 16, 20, 24, 32, 40, 48, 64` px.
- **Border Radii:** Cards `16px` (`--radius-lg`), Inputs/Chips `10px` (`--radius-md`), Pills `9999px`.
- **Elevation:** Prefer **1px hairline border + subtle tonal contrast** over heavy drop shadows; reserve soft diffused shadow (`0 8px 24px -8px rgba(28,25,23,0.08)`) exclusively for floating modals, `Cmd+K` palette, and Mobile Quick-Add sheets.
- **Motion Philosophy:** Fast, purposeful, never sluggish.
  - Micro-interactions (habit check, toggle, tab indicator): `140–180ms cubic-bezier(0.2, 0.8, 0.2, 1)`.
  - Sheets & Drawers: `220–260ms ease-out`.
  - Respects `@media (prefers-reduced-motion: reduce)` globally (instant opacity fades, zero spring movement).
- **Charting Aesthetic:**
  - Hairline horizontal gridlines only (no noisy vertical grid lines or heavy chart boxes).
  - Direct value callouts and clean custom interactive tooltips showing **native currency + display currency + FX date** for finance charts.
  - Maximum 4–5 harmonious muted palette tones per chart (plus subtle `"Other"` grouping so pie/bar charts never become rainbow soup).

---

## 3. Adaptive Multi-Device Layouts

Trifena adapts structurally—not merely shrinking pixels—across all three form factors:

### 3.1 Desktop / Laptop (≥ 1024px) — Spatial Power & Speed
```text
┌──────────────────────────────────────────────────────────────────────────┐
│ [ Space: ● Mine ▾ ]   [ 🔍 Jump or capture…  ⌘K ]   [ ● Synced ] [Avatar]│
├──────────────┬──────────────────────────────────────────┬────────────────┤
│ Slim Sidebar │          CUSTOMIZABLE BENTO CANVAS       │ Optional Right │
│ (collapsible)│  ┌──────────────────┐ ┌───────────────┐  │ Inspector      │
│              │  │ Daily Verse 2×1  │ │ Partner Pulse │  │ Drawer         │
│ ⌂ Dashboard  │  └──────────────────┘ └───────────────┘  │ (slides in for │
│ ◯ Habits     │  ┌──────────────────┐ ┌───────────────┐  │  item details, │
│ ☑ Tasks      │  │ Today's Routine  │ │ Monthly Cash  │  │  backlinks, or │
│ ✎ Notes      │  │ 2×2              │ │ & Splits 2×2  │  │  widget config │
│ € Money      │  │                  │ │               │  │  without full  │
│ ✦ Scripture  │  └──────────────────┘ └───────────────┘  │  page nav)     │
│ ◔ Analytics  │  ┌────────────────────────────────────┐  │                │
│ ───────────  │  │ 30-Day Consistency Heatmap  4×1    │  │                │
│ + Plugins    │  └────────────────────────────────────┘  │                │
│ ⚙ Settings   │                                          │                │
└──────────────┴──────────────────────────────────────────┴────────────────┘
```
- **Shortcuts:** `Cmd/Ctrl+K` (Command Palette), `N` (Quick Capture), `G then D/H/T/M/N` (Go to Dashboard/Habits/Tasks/Money/Notes), `[` (Toggle sidebar), `Esc` (Close inspector).
- **Drag-and-Drop Bento Grid:** 4-column desktop grid; explicit *"Customize Canvas"* toggle unlocks drag handles & resize buttons (`1×1`, `2×1`, `2×2`, `4×1`) so users never accidentally drag widgets while scrolling.

### 3.2 Tablet (768px – 1023px) — Fluid Two-Column Comfort
- Collapsible **64px Icon Rail** on the left (expands to drawer on tap).
- **2-Column Bento Canvas** with generous padding and **minimum 44×44px** touch targets everywhere.
- **Split-View Master-Detail** inside Notes, Money Transactions, and Scripture Study (list on left 38%, active document/reader on right 62%).

### 3.3 Mobile PWA (< 768px) — First-Class Thumb-Zone Ergonomics
```text
┌─────────────────────────────────────┐
│ (Safe-area top inset)               │
│ [ ● Mine ▾ ]   Good evening  [●] [⚙]│  ← Compact header + Sync dot
├─────────────────────────────────────┤
│ ┌─────────────────────────────────┐ │
│ │ ◄ Swipeable Today Summary Pill ►│ │  ← Compact horizontal peek strip
│ └─────────────────────────────────┘ │
│                                     │
│  ┌───────────────────────────────┐  │
│  │  Today's Habits (1-tap checks)│  │  ← Single-column calm Bento stack
│  └───────────────────────────────┘  │    (mobile-specific layout order!)
│  ┌───────────────────────────────┐  │
│  │  Money Snapshot & Split Bal.  │  │
│  └───────────────────────────────┘  │
│  ┌───────────────────────────────┐  │
│  │  Daily Verse & Reflection     │  │
│  └───────────────────────────────┘  │
│                                     │
├─────────────────────────────────────┤
│  ⌂Home   ◯Habits  ( + )  €Money  ☰  │  ← Max 4 user-pinned tabs + Center FAB
│         (Safe-area bottom inset)    │
└─────────────────────────────────────┘
```
- **Thumb-Zone Bottom Navigation:** Strictly capped at **4 user-pinned destinations** + a central raised **`+` Quick-Add FAB** (or 4 tabs + `More` drawer if > 4 plugins enabled; user chooses their favorite 4 tabs in Plugin Manager!).
- **Quick-Add Bottom Sheet:** Tapping `+` slides up an instant thumb-reachable action sheet showing **only enabled plugins** (e.g., *Log Expense*, *Check Habit*, *Add Task*, *Quick Note*, *10s Mood Check-In*), remembering your last-used action at the top.
- **PWA Craft Details:**
  - `viewport-fit=cover` + CSS `env(safe-area-inset-top)` / `env(safe-area-inset-bottom)` for notched iPhones & Android gesture bars.
  - Non-intrusive custom **"Install Trifena"** card shown inside Settings (and once gently after 3rd visit on supported browsers; iOS shows concise 2-step Share → Add to Home Screen guide).
  - Smooth pull-to-refresh feedback on mobile views to force an explicit sync check if desired.

---

## 4. Onboarding & Progressive Disclosure (< 60 Seconds to Value)

Zero blank-canvas paralysis. First-time sign-in runs a serene **3-step, < 60-second setup**:

1. **Step 1 — Welcome & Identity (10s):**
   - Confirm display name, primary **display currency** (auto-detected from browser locale, editable e.g. `EUR` / `INR` / `USD`), and **Theme** (Light / Dark / System + Accent).
2. **Step 2 — Assemble Your Starting Space (25s):**
   - Choose a curated **Starter Preset** (every toggle remains 100% editable anytime):
     - **Calm Minimalist:** *Habits + Notes + Daily Check-in*
     - **Intentional Daily OS:** *Habits + Tasks + Notes + Scripture + Analytics*
     - **Finance & Goals:** *Multi-Currency Money + Goals + Tasks + Analytics*
     - **Connected Pair Starter:** *Shared Money/Splits + Habits + Tasks + Scripture + Notes* (includes instant *"Generate Partner Invite Code"* card on dashboard)
     - **Build From Scratch:** Checkbox list of all plugins with 1-line descriptions.
3. **Step 3 — Immediate Alive Dashboard (25s):**
   - Lands on a pre-arranged, balanced Bento grid containing **only** the chosen plugins' starter widgets.
   - Each empty widget displays a calm **1-tap starter action** (e.g., *"Add your first daily habit — 10 seconds"* or *"Create your first wallet (EUR)"*) plus a dismissible 3-item *"Getting Started"* checklist card that disappears once completed or dismissed.

---

## 5. Profile Switching & Shared Views UX (Zero Privacy Ambiguity)

The #1 fear in relational apps is *"Am I writing into my private journal or where my partner can see it?"* Trifena eliminates this ambiguity structurally and visually:

### 5.1 Top Space Switcher Pill
Always anchored top-left across Mobile, Tablet, and Desktop:
- **`Mine` (Private Default):** Neutral paper pill + subtle Lock dot. Everything created here is private unless explicitly shared.
- **`Our Shared Space` (Active Circle):** Calm Indigo tint (`--status-shared`) + dual-avatar badge.
- **`Viewing [Partner Name]` (Cross-Profile Shared View):** Soft Indigo subtle top context ribbon across the viewport:
  > `👁 Viewing Sarah's shared space · Habits (Summary) · Scripture (Read-only)`  `[ Return to Mine ]`

### 5.2 Scoped Creation & Permission Indicators
- Inside every Quick-Add sheet and editor header, an unmistakable **Scope Pill** shows where the record will be saved (e.g., `🔒 Private` vs `👥 Our Shared Space`).
- In `view_only` or `summary_only` spaces, destructive/edit buttons are cleanly omitted (not awkwardly disabled everywhere), replaced by permitted actions like a gentle **Cheer** button or **Comment** field when allowed.
- When creating a personal item inside a plugin that has a sharing grant enabled (e.g., Notes or Scripture), an inline 1-tap toggle lets the user mark an individual item `Private to me` (item-level override).

---

## 6. Accessibility & Edge States

| Requirement | Concrete Standard |
|---|---|
| **Color Contrast** | Every text token verified ≥ **4.5:1** (normal text) and ≥ **3:1** (large text & UI icons) in both Light and Dark modes (WCAG 2.1 AA). Color is never the sole indicator—paired with icons/labels. |
| **Keyboard & Screen Readers** | Built on accessible headless primitives (Radix UI / Base UI) providing full roving tabindex, ARIA roles, dialog focus traps, and visible `2px` focus rings (`:focus-visible`). |
| **Touch Targets** | Minimum `44×44 px` interactive hit areas on mobile/tablet (even when visual icons are `20px`). |
| **Loading Skeletons** | Calm static/subtle-pulse skeleton shapes matching exact Bento widget dimensions—zero layout jump (CLS < 0.05). Because IndexedDB caches data locally, repeat opens skip skeletons almost completely. |
| **Optimistic Save & Sync Clarity** | Toggles and checks update immediately (`< 50ms`). Text editors show subtle muted status (`Saving…` → `Saved` → `Saved offline`). |
| **Offline Experience** | When network drops, a compact dismissible pill appears (`Offline — changes save locally and sync automatically`). Core reading, logging, and writing continue uninterrupted; network-dependent actions (e.g., generating a brand-new invite code) clearly state *"Requires internet connection."* |
| **Empty States** | Warm, concise 1-sentence guidance + single primary CTA button (never harsh blank white tables). |
| **Undo Toasts** | Every soft-delete, habit skip, archive, or expense removal triggers a 5-second bottom Undo toast (`"Note moved to Trash · [Undo]"`)—eliminating accidental-tap anxiety. |
