# Living Artwork — Platform-Wide Realization & Audit Readiness

Every surface of Project Trifena now shares the Living Artwork design language established on `feat/living-art-elevation`: the shin-hanga sky and foreground prints (`River valley` and `Open coast`), four daylight moods (`Morning`, `Golden hour`, `Evening`, `Night`) plus `Auto` and `Device`, three atmosphere levels (`Paper`, `Soft wash`, `Illustrated`), two materials (`Linen & ink`, `Smooth`), and intrinsic-height tactile paper surfaces.

The legacy `.page:not(.showcase)` migration fallback in `src/design-system/workspace.css` has been completely retired — 100% of built-in modules and core platform rooms render directly on `showcase` + `page-stock` (or split `codex showcase` for bound-book writing rooms).

---

## 1. Platform-Wide Realization Summary

### Built-in Modules (16 / 16 Unified)

| Module | Living Artwork Composition & Refinements |
| --- | --- |
| **Habits, Notes, Money** | Part 1 reference showcase implementations preserved pixel-exact across all 54 `design.spec.ts` baselines; `codex` bound-book styling shared cleanly with Scripture. |
| **Tasks** | `showcase` + `page-stock`; sentence-width quick-add (`44rem`); warm gradient Focus timer card paired beside Today (and placed first on phones); warm deckle Kanban Board columns with elevated cards; dated spine for Upcoming & Logbook; all 5 tabs fit cleanly on `390px` phones without clipping; active tab auto-scrolls into view on overflow; bespoke `hill` empty state + clear-filters action. |
| **Goals** | `showcase` + `page-stock`; warm folio goal cards pairing reading-width narrative & progress meter with a nested right-hand milestone checklist card; bounded secondary list (`52rem`) for Resting & Reached; `hill` empty states with tonal CTAs. |
| **Journal & Shared Questions** | `showcase` + `page-stock`; bounded daybook check-in (`46rem`) with tactile Mood/Energy weather buttons and ruled notebook lines beside a floating calendar folio; framed 365-day mood tapestry with explicit Rough → Bright legend and bounded month selector; elevated shared daily question room (`Questions.tsx`); `quill` empty states. |
| **Scripture** | `codex showcase` sharing bound-book surfaces with Notes; floating `codex-bar` tab strip; desktop marginal-reference study layout (`.verse-spread` + `.verse-marginalia`); phones open directly to a single verse page with `Browse verses · N` toggle; warm folio Reading Plans and contemplative Memory Studio card; canon-only structural invariant strictly preserved. |
| **Time (`rhythm`)** | `showcase` + `page-stock`; River-style italic `--water` date margin and warm card-stock agenda rows; hero gradient Next Countdown card and grid of deckle countdown plates; `boat` empty states. |
| **Body** | `showcase` + `page-stock`; quiet sky header with Habits-matched `Today` date bar and rounded pill day-strip inside `page-stock`; bounded check-in (`44rem`), elevated Hydration bar, and gradient "Beside your usual" vitals ring folio; `sprig` empty states. |
| **Insights (`analytics`)** | `showcase` + `page-stock`; warm deckle stat tiles with sparklines; framed Explorer comparison folio and "What moves together" observation plates with numeric equivalents; bound archival stationery card for Weekly Digest; `boat` empty state. |
| **People** | `showcase` + `page-stock`; warm birthday spotlight banner, active-row directory highlight, and sticky archival portrait folio beside the directory on desktop; `sprig` empty state. |
| **Travel** | `showcase` + `page-stock`; vintage passbook journey header with gradient framing, dated itinerary spine, separate deckle packing folio, and monospace confirmation-code pills; `boat` empty states. |
| **Upkeep (`home`)** | `showcase` + `page-stock`; prominent "Next up" maintenance spotlight card above italic room-grouped chore folios; QR asset labels preserved with crisp print quiet zone; `hill` empty states. |
| **Library** | `showcase` + `page-stock`; bound-book spine volume cards for In Progress works above a tinted commonplace quotation folio; `quill` empty state. |
| **Decisions** | `showcase` + `page-stock`; highlighted "Ready for honest hindsight" callout, ledger-style decision plates with dated review badges, and italic-numbered principle plates; `quill` empty states. |
| **Hearth** | `showcase` + `page-stock`; bounded quick-add above warm aisle cards (with clean trailing-border removal), framed weekly recipe cards, and server-enforced secret wishlist rooms; `sprig` empty states. |

### Core Platform Surfaces & Shell

- **The River & Story Mode:** Part 1 `Current` native range river stream preserved; `.story-page` upgraded with linen grain, `--deckle`, and `--binding` for print-ready chapters.
- **Trifena Forge & Custom Modules:** `ForgeStudio` upgraded with warm deckle blueprint cards, bounded builder (`44rem`), and sticky live sample; every generated `CustomModuleView` now renders on `showcase` + `page-stock` with dated Living Artwork cards and summary measure folio, automatically inheriting custom Art Worlds and daylight phases.
- **Living Relational Rituals ("Us"):** `showcase` + `page-stock`; Appreciation Jar envelope flap cleanly clipped inside `--deckle` corners, spined archival keepsake cards, spined State of Us letter folios, and 390px phone tabs fitting all three rituals without truncation. Server-enforced concealed-answer boundary untouched.
- **Connections / Circles / Invites / RBAC:** `showcase` + `page-stock`; warm circle folios, balanced Start vs. Join cards, and white `.qr` quiet-zone backing on generated invitation QR codes for Dark/Evening scannability.
- **Manage Modules:** `showcase` + `page-stock`; bounded `58rem` list with aligned filter header, distinct elevated cards for enabled modules vs. quiet resting rows for available modules.
- **Settings, Backup v4, Trash, Automations & BYOK AI:** `showcase` + `page-stock`; bounded `48rem` panels, Mood Studio single source of truth, spined `.caution-card` grouping consequential device/purge actions by effect, and refined archival preview card.
- **Shell, Omnibox, Inspector, Onboarding & Dashboard:**
  - Retired `.page:not(.showcase)` legacy CSS rules from `src/design-system/workspace.css`.
  - Upgraded `InspectorDrawer` with `prefers-reduced-motion` compliance, `visualViewport` tracking, opener focus restoration on close, and `--grain`/`--deckle` styling.
  - Upgraded `CommandPalette` (`.command-window`) with `--grain`/`--deckle`/`--binding`.
  - Upgraded `Tabs` in `Surface.tsx` to scroll the active tab into view when tab bars overflow horizontally.
  - Added Art World picker (`River valley` / `Open coast`) to `OnboardingFlow` Step 1 and added `--weather` light grading to `.setup-art` and `.endpaper`.
  - Removed redundant hover tooltip over visible `Synced` label in `AppShell.tsx` (replaced with `aria-label` + `data-sync`).
  - Extended Dashboard `BentoCanvas` ink-print motifs (`quill`, `sprig`, `boat`, `hill`) thoughtfully across all 16 built-in modules.

---

## 2. Verified Engineering, Bundle, Performance & Spark Metrics

Executed via `PATH="$PWD/.firebase/java25/Contents/Home/bin:$PATH" npm run verify:release` (exit code `0`):

| Gate / Metric | Observed Result | Budget / Threshold |
| --- | --- | --- |
| TypeScript strict (`tsc --noEmit` + server) | **0 errors** | 0 |
| Biome lint & format | **264 files · 0 errors · 0 warnings** | 0 |
| Design contract (`npm run check:design`) | **138 tokens · 366 classes · 0 violations** | 0 |
| Architecture boundaries (`npm run check:deps`) | **210 modules · 1,210 deps · 0 violations** | 0 |
| Unit & integration tests (`vitest run`) | **225 / 225 passed** (24 files) | 100% |
| Firestore Emulator security rules (`demo-trifena`) | **27 / 27 passed** (2 files) | 100% |
| Eager client JS bundle (gzip) | **148,981 B** (+0 B vs. Part 1) | < 160,000 B |
| Offline install precache (`sw.js`) | **55 entries (2,403.91 KiB)**; optional coast prints excluded | 0 plugin / 0 coast precache |
| Lazy module chunks (gzip) | `money` 21.1 KB, `scripture` 15.7 KB, `habits` 13.9 KB, `journal` 11.8 KB, all other 12 modules 4.0–8.6 KB | Lazy-only |
| Playwright `app` suite (WCAG 2.1 A/AA, 0 overlap, 0 horizontal scroll) | **86 / 86 passed** | 100% |
| Visual regression baselines (Darwin Chromium) | **252 / 252 passed** (`1440×900`, `820×1180`, `390×844` × light/dark) | `maxDiffPixelRatio: 0.0007` |
| Spark quota reads (seeded sandbox) | Dashboard **63** first / **27** repeat; Habits 27, Money 12, Journal 7, Goals 27, Scripture 27, Insights 34 | ≤ 70 / ≤ 30 dashboard |
| Speed suite (`test:speed`, isolated worker, 350 ms simulated latency) | **9 / 9 passed**: return visits **35.3–69.1 ms**, unreachable server **55.8 ms**, offline **42.1 ms**, everyday actions **2–16 ms**, warm module switches **11–16 ms** | < 500 ms return / < 100 ms actions |
| CSP & COOP alignment (`firebase.json` ↔ `server/app.ts`) | **Identical** (unit-tested); self-hosted fonts only | Exact match |
| Live deploy (`https://trifena-life.web.app`, `main` `49fd112`) | **HTTP/2 200**, 157 carried assets, missing `/assets/*` → **404**, Firestore unauth → **403**, Desktop & Mobile Chromium boot → **0 console/page/CSP/axe errors**, 0 external hosts | 100% live green |

---

## 3. Focused Visual Audit Checklist (Antigravity Neon xhigh Polish Pass)

Use this checklist against live `https://trifena-life.web.app` (and local sandbox `TRIFENA_FORCE_LOCAL_SANDBOX=true HOST=127.0.0.1 PORT=4173 npm start`) across **Desktop (`1440×900`)**, **Tablet (`820×1180`)**, and **Mobile (`390×844`)**:

1. **Art Worlds × Daylight Phases × Atmosphere:**
   - [ ] Audition `River valley` and `Open coast` across `Morning`, `Golden hour`, `Evening`, `Night`, and `Paper` (confirm hierarchy holds completely on plain `Paper` without prints or SVG cuts).
   - [ ] Check heading legibility (`--ink-sky`) over the sunlit / moonlit horizon across long module titles (`Assemble your Trifena`, `Craft your own modules`, `How is today?`, `Shared Rituals`).
   - [ ] Verify `Linen & ink` vs. `Smooth` surfaces and `Compact` / `Balanced` / `Spacious` density extremes with `108%` text scale.
2. **Newly Elevated Modules (Spot-Check Visual Craft):**
   - [ ] **Tasks:** Sentence-width capture bar, Focus timer well (top on phone/tablet, right on desktop), Kanban lane card rhythm and horizontal scroll on `390px`, all 5 tabs visible without truncation.
   - [ ] **Goals:** Two-column folio with nested milestone card; Resting/Reached secondary list proportion.
   - [ ] **Journal:** Daybook check-in + floating calendar card; Year 365-day mood tapestry + Rough→Bright dot legend; Circle shared daily question.
   - [ ] **Scripture:** Bound-codex split on desktop with right marginal references column; single-page verse view on `390px` phone with `Browse verses · N` toggle; Reading Plans & Memory Studio cards.
   - [ ] **Time & Body:** Italic date numerals & `23 days to go` countdown folio; Body `Today` date bar, pill day-strip, Hydration bar, and "Beside your usual" ring vitals card.
   - [ ] **Insights & People:** Stat tiles with sparklines, Explorer chart folio, Weekly Digest stationery letter; People directory highlight & sticky portrait folio.
   - [ ] **Travel, Upkeep, Library, Decisions, Hearth:** Travel passbook header + itinerary/packing split; Upkeep "Next up" spotlight + italic room folios; Library spined book volumes + commonplace quote slip; Decisions hindsight callout & ledger plates; Hearth aisle cards (no trailing bottom hairline) & recipe cards.
3. **Core Rooms, Drawers & Micro-Interactions:**
   - [ ] **Trifena Forge & Forged Trackers:** Blueprint deckle cards, bounded builder beside sticky live sample, and generated custom module inheriting `Open coast` / `Evening` seamlessly.
   - [ ] **Rituals ("Us") & Connections:** Clipped Appreciation Jar envelope flap, 390px tabs fitting cleanly, spined State of Us letter folios, Circle folio & white-backed QR invitation code in Dark mode.
   - [ ] **Manage Modules & Settings:** Aligned `Show` filter header, enabled vs. available module contrast, spined `.caution-card` on Account & Trash.
   - [ ] **Omnibox (`Cmd+K`), Quick Capture, Inspector Drawer & Onboarding:** Paper texture consistency, focus restoration on `Escape`, touch-drag bottom sheet dismissal, and Art World selection in Onboarding Step 1.
4. **Physical Device & Real-Account Checks (Human Verification Required):**
   - [ ] Real iOS/Android PWA standalone safe areas (`env(safe-area-inset-top/bottom)`) and virtual keyboard clearance above sheet footers.
   - [ ] Real Google Sign-In + live multi-account circle sharing & secret wishlist claim flow on `https://trifena-life.web.app`.
   - [ ] VoiceOver / TalkBack screen-reader pass on River slider, Journal year map, and Rituals tabs.
