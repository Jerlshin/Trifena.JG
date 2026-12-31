# Visual Mastery Pass 4 of 4 — Shared Life & World (`People`, `Travel`, `Upkeep`, `Hearth`)

Branch: `feat/visual-pass-4-world` · Base: `b5b6627`

## Summary of Visual Craft Elevations

All changes consume existing design tokens in `src/design-system/tokens.css` and existing primitives (`Freshness`, `Spans`, `Month`, `Heat`, `Dated`, `Sheet`, `Tabs`, `Tick`) without altering schemas, queries, Firestore rules, shared global tokens, or any other module.

### 1. `People` — Warm Personal Circle & Address Book
- **Files:** `src/design-system/life/people.css`, `src/plugins/people/{People,Letter,Gifts,Rings,Widget}.tsx`
- **Craft changes:**
  - Differentiated the upcoming birthday keepsake note (`.birthday-note`) with a warm sunlit wash and `--sun` edge instead of colliding visually with the selected-row `--accent-soft` tint.
  - Added comfortable horizontal inset and hover/selected folio-tab framing on `.people .entry`, framed the `"Due a hello"` list in a soft `.due-folio` panel, italicized embossed `.letter-group > h2` index headers, and made the `.letters` alphabet jump bar a single-row thumb-friendly horizontal strip on phones (`≤767px`).
  - Framed the open letter page (`.person-folio`) with asymmetric `--folio` geometry, a ruled `.person-head` masthead displaying the relationship pill (plus shared-rhythm / resting pills gated by `on('warmth')`), a postage-bordered `.postage` 52-week contact strip, a cohesive `.warmth-band` rhythm panel, tactile `.reach-bar` contact chips with a highlighted post-call prompt (`.reach-prompt`), and literary inset styling for notes (`.memory`).
  - Styled `"Last year"` gifts as an italic keepsake note (`.gift-memory`), gave shared-circle gift privacy warnings a clear `--scope` border/tint (`.gift-privacy`), gave quiet days of remembrance (`data-quiet="true"`) dignified italic paper framing, elevated `Rings` with concentric dashed radial washes, central anchor dot, upper-left ring labels (`Weekly`, `Monthly`, `Seasonal`), and group-tinted stones, and added group portraits and warm birthday highlights to the dashboard `Widget`.

### 2. `Travel` — Tactile Journey Dossier
- **Files:** `src/design-system/life/travel.css`, `src/plugins/travel/{Travel,Now,Days,Tickets,Costs,Widget}.tsx`
- **Craft changes:**
  - Made all three journey phases unmistakably distinct at first glance via `data-phase` cover treatments and a `.phase-stamp` badge: cool horizon sky paper for **Planning**, warm sunlit departure stock with a live `--sun` dot and accent bar for **On the way**, and an archival double-ruled linen cover with italic Fraunces lead for **Memory**.
  - Elevated `Now` into a boarding-pass counter card (`.now-card`) with a kind-colored top edge, perforated `.now-code` well, instant positive copy confirmation (`data-copied="true"` + `Check` icon), a pill-framed dual-timezone clock strip (`.travel-clocks`), and a calm positive `.offline-ready` banner when offline.
  - Enhanced `.ticket` cards with left series bars, semicircular perforation punch notches on `.ticket-stub`, compact stub sizing when a booking has no code (`data-bare="true"`), clean rectangular multi-line address buttons on narrow tablet columns, and a non-wrapping `.bookings-head` action group.
  - Elevated the itinerary spine (`Days.tsx`) with sunlit `data-today="true"` framing, editorial destination chapter pins (`.day-place`), wider non-wrapping weekday columns (`9.5rem`, fixing `"Wednesday"` line-wrap), compact low-profile dashed open-day slots (`data-empty="true"`), balanced 3-column `.planning-table` sizing, `#envelopeTag` Money pills (`.envelope-note`), expiring-soon warning pills on `Papers`, and a lightweight phase stamp on the dashboard `Widget` (keeping the widget chunk isolated from the route bundle).

### 3. `Upkeep` (`home`) — Calm Home Stewardship & House Manual
- **Files:** `src/design-system/life/house.css`, `src/plugins/home/{House,Assets,Widget}.tsx`
- **Craft changes:**
  - Separated Upkeep's hero card (`.upkeep-next`) visually from Hearth with cool water-tinted architectural framing, a live inline `FreshnessBar`, left-aligned Fraunces button lead, and a serene positive `data-calm="true"` `"Everything is cared for"` state.
  - Framed `.floor-plan` inside an architectural plan mat with softly rounded blueprint `.room-tile` cells, meniscus-edged water fill, higher-contrast diagonal hatching that holds in dark mode and print, and crisp selected-room emphasis.
  - Widened `.freshness` bars for legibility and added non-punitive calm care edges (`data-care="ready" | "long" | "new" | "fresh"`) distinguishing just-due from long-due without red.
  - Elevated `Assets` into house-manual index vault cards with top room tabs, miniature QR indicators, tabular serial numbers, and semantic warranty pills (`soon` amber, `active` positive, `ended` quiet), framed the `AssetView` QR code inside a dashed `.label-card` physical sticker preview, refined the 3-up A4/Letter `@media print` `.labels` typography (preserving exact printed text order), and styled dashboard warranty notices (`.warranty-alert`) and room pills.

### 4. `Hearth` — Warm Shared Table & Sealed Secret Wishlists
- **Files:** `src/design-system/life/house.css`, `src/plugins/hearth/{Groceries,Table,Recipe,Wishes}.tsx`
- **Craft changes:**
  - Differentiated Hearth as the warmest stock of all rooms using sunlit `--glint`/`--sun` washes on `.hearth-tonight`, `.kitchen-bar`, `.usuals-sheet`, `.aisles > section`, and `.recipes > li`.
  - Unified quick-add, item count, list filters, Shop CTA, and aisle reorder into `.kitchen-bar`, replaced multi-column CSS flow on `.aisles` with an intrinsic-height responsive grid (`auto-fit`), added a subtle perforated top notepad edge + circular `.aisle-count` badges, and added a GPU-composited `scaleX` strike-through crossing out ticked grocery rows in `--tap` before they linger and fold.
  - Framed the week header (`.week-bar`), turned `.recipes` into warm Fraunces recipe cards, added a step-progress bar (`.cook-progress`) to Cook mode and warm framed `.shop-aisle` sheets (preserving `≥4rem` thumb rows), and highlighted today's slot on the dashboard `.evenings` strip.
  - Elevated **Secret Wishlists** with warm gift-folio framing (`.wish-groups`), unmistakable wax-seal claim pills (`.wish-badge` with `Gift`/`Lock` icons for givers only, zero extra text on recipient rows), and tactile `.wish-envelope` cards with circular `.wax-seal` medallions cleanly differentiating recipient (`secret` — identical whether claimed or unclaimed), revealed (`opened`), claimer (`yours`), third-person giver (`taken`), and unclaimed (`free`) views while preserving 100% server-enforced R-4 privacy.

---

## Verification Results

- `npm run typecheck`: **0 errors**
- `npm run lint` (`biome check .` + `npm run check:design`): **0 errors, 0 warnings** (`672 files`, `Design contract OK · 156 tokens · 741 classes`)
- `npm run check:deps`: **0 violations** (`498 modules, 3503 dependencies cruised`)
- `npm run test` (Vitest): **94/94 test files passed, 2,305/2,305 tests passed**
- `npm run build`: **0 errors** (client + server built cleanly; split plugin chunks remain lean: `People` 11.35 KB / Widget 1.51 KB, `Travel` 12.09 KB / Widget 1.35 KB, `Home` 8.25 KB / House 6.26 KB, `Hearth` 11.80 KB / Widget 1.23 KB gzip)
- **Sandbox Playwright Verification (`E2E_PORT=4174`):**
  - All 73 tests across `tests/e2e/people.spec.ts`, `tests/e2e/travel.spec.ts`, `tests/e2e/home.spec.ts`, and `tests/e2e/hearth.spec.ts` passed with **0 console/page errors**, **0 WCAG 2.1 AA axe violations**, **0 layout overlaps**, and **0 horizontal overflows**.
  - Visually inspected before & after screenshots across **Desktop (`1440×900`)**, **Tablet (`820×1180`)**, and **Mobile (`390×844`)** in **Morning (light)** and **Evening/Night (dark)** modes, including People Folio/Dates/Rings, Travel Active/Planning/Memory/Now, Upkeep Floorplan/Assets/Boiler Label Preview, and Hearth Groceries/Meals/Circle Secret Wishlist Envelopes (recipient, claimer, and third-person views).

---

## Notes for the Final Integrator Pass

1. **Visual snapshot baselines:** `tests/e2e/places.spec.ts-snapshots/` (and `design.spec.ts-snapshots/` if shared classes changed) were intentionally left untouched by Pass 4 to avoid merge conflicts across parallel worktrees. Once Passes 1–4 merge, review the visual diffs for `people`, `travel`, `upkeep`, and `hearth` across `1440`, `820`, and `390` (light & dark) and refresh the snapshots together.
2. **External shared CSS classes observed in `people.css` and `house.css`:**
   - `people.css` defines `.memory`, `.portrait`, `.date-line`, `.people`, and `.bring-list`, which are also referenced by other modules (`journal`, `habits`, `body`, `library`, `connections`, `rituals`). Pass 4 preserved their existing contracts and scoped new styling to module-owned classes; the Final Integrator may want to audit whether any of those shared utilities belong in `records.css`.
   - `house.css` defines `.qr`, `.room`, `.steps`, and `.finder`, which are also referenced outside `home`/`hearth` (`connections`, `analytics`, `library`, `habits`, `tasks`). Pass 4 kept all four backward-compatible.
3. **Playwright screenshot timeout in `home.spec.ts`:** `tests/e2e/home.spec.ts` (`every view is sound in light/dark`) runs 12 axe scans + 12 full-page screenshots inside a single test without a raised `test.setTimeout(90_000)` (unlike `people.spec.ts` and `travel.spec.ts`). When `SHOTS` is set under heavy CPU load, it can exceed the default 30s timeout; raising `test.setTimeout(90_000)` during integration will keep screenshot capture runs reliably green.
4. **Optional shared token opportunity:** Hearth and Travel both rely on `color-mix(in srgb, var(--glint) / var(--sun), var(--card-stock))` for warm sunlit stationery stock. If Passes 1–3 also benefit from a warm-paper surface token, promoting a dedicated `--warm-stock` token into `tokens.css` in the Final Integrator Pass could further unify warm paper washes in both Morning and Night modes.
