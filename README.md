# Trifena — Modular Personal & Relational Life-OS

> **Version 2.0 is live at [trifena-life.web.app](https://trifena-life.web.app).** All 16 built-in Life-OS modules, the Core Integration Fabric, Trifena Forge (no-code custom modules), and Living Relational Rituals run on **Firebase Spark ($0/month)**. See [v2.0 release verification & measurements](docs/v2/06-v2-release-verification.md).

**Trifena** is an installable, offline-first personal and shared Life-OS across phone, tablet, and laptop. Turn on only the modules that fit your season of life, craft your own trackers with zero code in **Trifena Forge**, keep personal records private behind hard Firestore walls by default, and share selected spaces or rituals with approved circles.

---

## One visual system

Every screen, from the public cover to the Trash, runs on one design system: *The River at Dawn*, set in self-hosted Fraunces and DM Sans, in light and dark, with six accents. Use `VITE_FORCE_LOCAL_SANDBOX=true npm run dev` to explore with local data. Open `/` for the product or `/design` for the development-only Field guide.

| Command | What it proves |
|---|---|
| `npm run check:design` | Tokens in sync, no raw colours, no classes or utilities outside the system, no selector with two homes |
| `npm run check:deps` | No cross-plugin imports, Firebase only in its adapter, primitives only from the design system |
| `npm run test:design` | 228 reviewed screenshots at three sizes in light and dark, each with WCAG 2.1 AA checks |
| `npm run verify:release` | Everything above plus types, unit tests, bundle budget, 27 Firestore rules tests and the browser suite |

Read the [final verification](docs/transformation/FINAL-VERIFICATION.md), [navigation audit](docs/transformation/01-ia-audit-and-architecture.md) and [visual system](docs/transformation/02-visual-identity-and-design-system.md).

## Opt-In Module Universe (16 Built-In + Trifena Forge)

Turn on only what you need. A disabled module renders **0 UI elements**, attaches **0 Firestore listeners**, downloads **0 KB**, and keeps all historical data safe.

### Core Modules (Tier 1)
| Module | Highlights |
|---|---|
| **Habits & Routines** | Timezone-safe binary, measured, limit & anchored step-runner routines, Low-Battery MVH scaling, grace days, year heatmaps & Together Days |
| **Tasks & Focus** | Natural-language shorthand (`Call mom next fri 20m every month !high #family`), Today/Upcoming/Board/Logbook & built-in Focus Timer |
| **Notes & Second Brain** | Live Write/Split/Read Markdown, inline dashboard Scratchpad, fuzzy `[[links]]`, conflict-copy protection & server-locked Time Capsules |
| **Money & Splits** | Exact integer math in 32 currencies with frozen daily FX, Net Worth & 30-day Runway, `#trip` envelopes, bills & fewest-payment circle splits |
| **Scripture & Reflections** | 73-book & 66-book canon navigation (zero bundled copyrighted text), Study Chains, 3-stage Cloze Verse Memory studio, Prayer List & reading plans |
| **Mood & Journal** | 10-second Emotion Compass check-in, clickable Year-in-Pixels, weekly reflection & blind-reveal circle questions |
| **Goals & Milestones** | Quarterly/yearly milestones live-linked to habits, savings wallets, tasks, library & custom Forge modules |
| **Insights** | Cross-module trends, dual-series correlation visual proof, Life-Area balance & 1-tap Sunday digest to Notes |

### Expanded Life-OS Modules (Tier 2 — Opt-In)
| Module | Highlights |
|---|---|
| **Time & Countdowns** | Calm agenda, milestone countdowns, focus time-blocks & 100% offline `.ics` calendar import/export |
| **Body & Care** | Sleep, movement, hydration, recovery & symptom factors packed into 12 monthly rollups/year behind a hard `personal_only` wall |
| **People & Care** | Personal CRM with gentle keep-in-touch warmth meters, birthdays, favorites & year-round gift ideas vault |
| **Travel & Trips** | Planning / Active / Memory trip hubs, carry-on & international packing templates, offline booking codes & `#trip` Money link |
| **Home & Assets** | Cadence-based room upkeep freshness meters plus appliance/warranty vault with printable QR labels |
| **Library & Learning** | Books, articles, podcasts, films & courses with progress bars, mood tags, commonplace quotes & Goals linking |
| **Decisions & Ledger** | Capture major choices, options & assumptions, resurface on outcome review date, and distill operating principles |
| **Hearth & Wishlists** | Aisle-grouped groceries, weekly meals (1-tap ingredients to groceries) & server-enforced Secret Gift Wishlists |

### Platform Fabric & Moonshots
- **Trifena Forge (`/forge`):** Build custom micro-modules with up to 12 typed fields (or install 6 curated 1-tap blueprints) that automatically inherit Bento widgets, Insights correlations, Goals metrics, The River, `[[links]]`, Backups & `custom_*` RBAC.
- **The River (`/river`):** Unified chronological Life Timeline & printable editorial Story Mode across every enabled module.
- **Universal Omnibox (`Cmd+K` / Mobile `+`):** Synchronous natural-language capture router (`spent 18.50 EUR ramen`, `slept 7.5h`, `read Deep Work`, `Ps 23:1`) plus instant 0-read IndexedDB search across all modules.
- **Living Context Modes ("Scenes"), Sub-Feature Toggles, Low-Battery Mode & Local Automations:** Hyper-customizable density, surfaces (*Linen & Ink* & *Studio Glass*), 6 accents, per-module sub-feature toggles, and declarative client-side *Rhythms & Triggers*.
- **Living Relational Rituals (`/rituals`):** Server-clock-locked Appreciation Jar, blind-reveal monthly *State of Us* sync, and printable *Together Chapters*.
- **Sovereign Data Portability (`trifena-backup-v4`):** Verified SHA-256 plain JSON + AES-256-GCM passphrase-encrypted `.trifena.enc` backups (lossless upgrade from v1/v2/v3), CSV spreadsheets, Obsidian Markdown Vault `.zip`, and Printable Life Book `.html`.

---

## Documentation (`/docs` & `/docs/v2`)

| Document | Focus |
|---|---|
| [Design migration verification](docs/transformation/FINAL-VERIFICATION.md) | Migrated surfaces, retired files, enforcement, test counts, bundle sizes, Spark numbers and live checks |
| [v2.0 Verification & Measurements](docs/v2/06-v2-release-verification.md) | Automated gates, exact bundle sizes, Spark read/write budgets, shipped features & known limits |
| [v2.0 Blueprint (`docs/v2/01`–`05`)](docs/v2/03-bold-life-os-vision-and-feature-catalog.md) | v1.0 audit, competitor teardown, Life-OS vision, Core Integration Fabric & Spark feasibility |
| [v1.0 Architecture & ADRs (`docs/00`–`10`)](docs/10-v1-verification.md) | Foundational principles, plugin contracts, RBAC model, design tokens & v1.0 measurements |

---

## Agent & Contributor Conventions

See [AGENTS.md](AGENTS.md) for strict architectural boundaries, financial integer-math rules, Firestore quota guardrails, security testing mandates, and deployment rules.
