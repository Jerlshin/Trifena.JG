# 06 · Version 2.0 Release Verification

Version 2.0 delivers the complete `docs/v2/` Life-OS blueprint on **Firebase Spark ($0/month)** — zero paid APIs, zero server functions, zero trackers, and strict modular isolation across **16 opt-in built-in modules**, **Trifena Forge** (no-code custom micro-modules), the **7-primitive Core Integration Fabric**, **Living Relational Rituals ("Us")**, and an **opt-in client-side BYOK AI reflection adapter** (disabled by default).

---

## 1. Reproduce Every Automated Gate

```sh
PATH="$PWD/.firebase/java25/Contents/Home/bin:$PATH" npm run verify:release
```

Requirements: Node 22+, Playwright Chromium, and Java 25 (`.firebase/java25`). To explore locally without a Google account:

```sh
TRIFENA_FORCE_LOCAL_SANDBOX=true HOST=127.0.0.1 PORT=4173 npm start
```

| Gate | Measured Result |
| --- | --- |
| TypeScript (`tsc --noEmit` + server) | **0 errors** |
| Biome (`biome check .`) | **0 errors, 0 warnings** (189 files) |
| `dependency-cruiser` (`npm run check:deps`) | **0 violations** (173 modules, 958 dependencies, 0 cross-plugin imports, 0 cycles) |
| Vitest unit & integration (`npm run test`) | **16 files, 158 passed** |
| Firestore Emulator security rules (`npm run test:rules`) | **2 files, 27 passed** (7 adversarial personas, capability walls, `custom_*` Forge, Secret Wishlists, Appreciation Jar clock locks, 32-currency FX bounds, zero-cron Trash purge) |
| Playwright E2E + `@axe-core` (`npm run test:e2e`) | **36 passed**, **0 WCAG 2.1 A/AA violations**, 0 overlaps, 0 horizontal overflow across Desktop (`1440×900`), Tablet (`820×1180`), and Mobile PWA (`390×844`) in Light & Dark |
| Eager HTML-loaded shell (`npm run audit:bundle`) | **134,369 bytes (`131.2 KB` gzipped)** — budget `< 160 KB`, 0 disabled plugin bytes in `index.html` or `sw.js` precache |

---

## 2. Lazy Plugin & Feature Bundle Footprint (Gzip)

Every domain module, Trifena Forge studio & runtime, The River, Living Relational Rituals, Sovereign ZIP/Life Book exporter, and BYOK reflection panel is strictly code-split and downloads **0 KB** unless enabled/opened.

| Module / Surface | Gzip Size |
| --- | ---: |
| **Core Eager Shell (`index.html` entries)** | **131.2 KB** (`134,369 B`) |
| Money & Splits (`money`) | 20.5 KB |
| Scripture & Reflections (`scripture`) | 14.9 KB |
| Habits & Routines (`habits`) | 13.5 KB |
| Mood & Journal (`journal`) | 10.9 KB |
| Notes & Second Brain (`notes`) | 7.8 KB |
| Insights (`analytics`) | 7.7 KB |
| Tasks & Focus (`tasks`) | 6.5 KB |
| Goals & Milestones (`goals`) | 5.5 KB |
| Hearth & Wishlists (`hearth`) | 3.9 KB |
| Body & Care (`body`) | 3.5 KB |
| Time & Countdowns (`rhythm`) | 3.5 KB |
| Library & Learning (`library`) | 3.5 KB |
| Decisions & Ledger (`decisions`) | 3.4 KB |
| Home & Assets (`home`) | 3.4 KB |
| Travel & Trips (`travel`) | 3.4 KB |
| People & Care (`people`) | 2.9 KB |
| Trifena Forge Studio + Generic Runtime | 5.3 KB (lazy) |
| Living Relational Rituals (`Rituals`) | 3.2 KB (lazy) |
| The River (`River`) | 2.3 KB (lazy) |
| Sovereign Markdown ZIP & Life Book Exporter | 2.0 KB (lazy) |
| Optional BYOK AI Panel (`ByokPanel`) | 1.8 KB (lazy, off by default) |

---

## 3. Firebase Spark Quota Measurements

Measured in Playwright ([tests/e2e/quota.spec.ts](../../tests/e2e/quota.spec.ts)) with **all 16 built-in modules enabled simultaneously**, 4 months of seeded multi-module history, and an active shared Circle:

| Surface / Visit | Measured Reads | Spark Budget Gate |
| --- | ---: | ---: |
| First dashboard of the day (all 16 modules on) | **66** | ≤ 70 |
| Repeat dashboard visit | **28** | ≤ 30 |
| `p/journal` | **7** | ≤ 70 |
| `p/money` (12 months) | **20** | ≤ 70 |
| `p/habits`, `p/scripture` | **27** | ≤ 70 |
| `p/goals` | **28** | ≤ 70 |
| `p/analytics` | **34** | ≤ 70 |

| Write Operation | Reads | Writes |
| --- | ---: | ---: |
| Private habit check-in (log + monthly rollup) | 0 | 2 |
| Atomic money transaction (entry + month + balances) | 0 | 3 |
| Daily journal check-in (entry + monthly rollup) | 1 | 2 |
| Debounced revision-safe note save | 1 | 1 |

A daily power user opening the dashboard 15 times and visiting 20 module views across all 16 enabled modules stays around **~1,000–1,400 reads/day** — under **3%** of Firebase Spark's 50,000 reads/day ceiling.

---

## 4. What Shipped in v2.0

1. **All 18 v1.0 Audit Fixes:** Deduplicated mobile PWA bottom bar (zero duplicate `Plugins` buttons), offline circle resilience, `<Feed>` layout fix, `Habits` `Weekdays` bug fix + single-query circle graph, `Tasks` overdue dashboard awareness, `Goals` zero silent writes inside `useEffect`, `tabular-nums` on `.hero`/`.stat`, unified `domAnimation` + 4-tier button hierarchy, deep links (`/p/:id/item/:itemId`) + Inspector drawer, 32-currency FX reference bands in client & Firestore rules, zero-cron owner Trash permanent purge, O(1) Money Splits default window, and automatic `summary_only` publishing.
2. **Core Integration Fabric (7 Primitives):** Canonical `trifena://` URIs + 0-read IndexedDB secondary index (`<5 ms` search & bidirectional backlinks), **The River** (Unified Life Timeline + printable Story Mode), synchronous **Universal Omnibox** (`Cmd+K` / mobile `+`), **Sub-Feature Toggles** inside every module, **Living Context Modes ("Scenes")**, **Low-Battery Mode** (energy-adaptive MVH scaling), and **Local Automations ("Rhythms & Triggers")**.
3. **Deep Tier 1 Elevation of All 8 Existing Modules:** Anchored routines + step-runner + MVH scaling (`habits`); rich NL parser + Focus Timer + Logbook (`tasks`); Write/Split/Read live Markdown + inline dashboard Scratchpad + templates (`notes`); Net Worth + 30-day Runway + `#trip` Envelopes + annualized bills (`money`); Study Chains + 3-stage Cloze Verse Memory studio + Prayer List + synced circle plans (`scripture`, still zero bundled copyrighted text); Emotion Compass + clickable Year-in-Pixels + keepsake export (`journal`); live-reading Goals with explicit sync (`goals`); Dual-Series Visual Proof overlay + Life-Area balance + 1-tap Save Digest to Notes (`analytics`).
4. **8 New Opt-In Tier 2 Life-OS Modules:** `rhythm` (Agenda, Countdowns & offline `.ics`), `body` (packed monthly sleep/movement/hydration/care rollups behind a `personal_only` wall), `people` (Personal CRM, warmth decay & gift vault), `travel` (3-phase Trip Hubs, packing templates & `#trip` Money link), `home` (freshness chores & warranty vault with printable QR labels), `library` (media queue, moods & commonplace quotes), `decisions` (outcome review ledger & principles), and `hearth` (groceries, meal-to-grocery planner & server-enforced Secret Wishlists).
5. **Trifena Forge, Living Relational Rituals & Sovereign Backup v4:** No-code custom micro-module studio (`custom_*` RBAC + 6 curated 1-tap blueprints), server-clock-locked Appreciation Jar & monthly blind-reveal State of Us sync, opt-in browser-local BYOK AI reflection with mandatory redaction preview, and `trifena-backup-v4` covering all 16 built-in modules + Forge custom modules + lossless `v1`/`v2`/`v3` migration + AES-256-GCM encryption + zero-dependency Obsidian Markdown Vault `.zip` & Printable Life Book `.html` exports.

---

## 5. Known Limits

- **Zero-Cron Trash Purge:** Expired items (>30 days) are highlighted with a calm one-tap permanent purge banner inside Settings → Trash (owner-only, server-enforced `resource.data.deletedAt != null`). Fully automatic background deletion without user action would require a paid scheduled function.
- **Shared FX Table:** The first signed-in user on a UTC day writes `/fxRates/{YYYY-MM-DD}`. Both the client and Firestore rules validate rates across all 32 ISO-4217 currencies against reference magnitude bands to prevent poisoned entries; manual per-entry FX override remains available offline.
- **Optional BYOK AI Reflection:** Strictly disabled by default. API keys are stored solely in browser `localStorage` (cleared on sign-out) and never touch Firestore or any Trifena server.
