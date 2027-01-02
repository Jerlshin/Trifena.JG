# Trifena — Modular Personal & Relational Life-OS

[Open Trifena](https://trifena-life.web.app) · [Personal OS release report](docs/personal-os/RELEASE-REPORT.md)

**Trifena** is an installable, offline-first personal and shared Life-OS across phone, tablet, and laptop. Turn on only the modules that fit your season of life, craft your own trackers with zero code in **Trifena Forge**, keep personal records private behind hard Firestore walls by default, and share selected spaces or rituals with approved circles.

---

## Finding your way

| Instrument | How to use it |
|---|---|
| Horizon Bar | It leaves while you read or write and returns when you scroll up, touch the top edge or press **Alt+H**. Open the Trifena mark for more. Pin the bar, change Scenes, manage rooms and connections, or open Settings, Backup and Trash. The space switcher shows who can see the work. |
| Living Dock | Home and the current Scene’s rooms stay within reach. In a room it rests as a slim thread. Tap it, pull it up, move the pointer there or press **Alt+L**. Atmosphere & Art Studio can keep it open. Swipe up, choose Almanac or press **Alt+A** to open all enabled rooms, including tools made in Forge. |
| Draft Shelf | Type in a room or use **Keep on Draft Shelf** in a supported sheet. Come back via the feather. Parked forms stay in the current tab and space. Switching audiences clears the shelf. Notes and Journal also keep their independent device drafts. |
| Radial Dial | Tap the orb or use **Cmd/Ctrl+K** to search and capture. Hold, flick, tap the compass, or press **Alt+V** for room actions. Trace or scroll the arc, use the previous and next controls, or press the arrow keys and Enter. |
| Sanctuary | Press **Alt+S** or tap the focus icon. Use **Esc**, the leaf, or the top edge to bring the instruments back. |

Open **Atmosphere & Art Studio** to set how Trifena feels. A small live page shows every change.

- **Art** is how the places are painted (Natural, Artistic or Painting), where you are (River valley, Love letter or Open coast) and how strong the pictures are.
- **Light** stays as you set it or follows your local time, and you decide when each light begins.
- **Feel** goes with the art. You can also mix colours, texture and frames from different styles, and pick the accent, headings, text size and spacing.
- **Scenery** slows or stops the movement and switches the middle landscape, mist, birds, petals, ripples, the closing scene, plants, drawings and depth one by one.
- **Controls** is for the glass, the dock, the top bar and the dial. Lighter glass switches off pointer effects.

Settings has the same choices, with your dashboard and region beside them. Low-Battery Mode also leaves the sky still.

## One visual system

Organic Liquid Glass carries the artwork from the cover into each room. The design uses self-hosted Fraunces and DM Sans, three art styles, three worlds, four times of day and six accents. Use `VITE_FORCE_LOCAL_SANDBOX=true npm run dev` to explore with local data. Open `/` for the product or `/design` for the development-only Field guide.

| Command | What it proves |
|---|---|
| `npm run check:design` | Tokens in sync, no raw colours, no classes or utilities outside the system, no selector with two homes |
| `npm run check:deps` | No cross-plugin imports, Firebase only in its adapter, primitives only from the design system |
| `npm run test:design` | 228 reviewed screenshots at three sizes in light and dark, each with WCAG 2.1 AA checks |
| `npm run verify:release` | Full gate with 282 visual comparisons, accessibility and latency checks, types, unit tests, bundle budget and the rules emulator |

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
| **Scripture & Reflections** | 73-book & 66-book canon navigation (zero bundled copyrighted text), reading plans that wait, verses by heart & prayers with their story |
| **Mood & Journal** | 10-second Emotion Compass check-in, clickable Year-in-Pixels, weekly reflection & blind-reveal circle questions |
| **Goals & Milestones** | Quarterly/yearly milestones live-linked to habits, savings wallets, tasks, library & custom Forge modules |
| **Insights** | Questions about two measures, honest links between modules, your week on one page & areas of life |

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
- **Universal Omnibox (`Cmd/Ctrl+K` or tap the dial):** Synchronous natural-language capture router (`spent 18.50 EUR ramen`, `slept 7.5h`, `read Deep Work`, `Ps 23:1`) plus instant 0-read IndexedDB search across all modules.
- **Living Context Modes ("Scenes"), Sub-Feature Toggles, Low-Battery Mode & Local Automations:** Hyper-customizable density, surfaces (*Linen & Ink* & *Studio Glass*), 6 accents, per-module sub-feature toggles, and declarative client-side *Rhythms & Triggers*.
- **Living Relational Rituals (`/rituals`):** Server-clock-locked Appreciation Jar, blind-reveal monthly *State of Us* sync, and printable *Together Chapters*.
- **Sovereign Data Portability (`trifena-backup-v5`):** Verified SHA-256 plain JSON + AES-256-GCM passphrase-encrypted `.trifena.enc` backups (lossless upgrade from v1–v4), CSV spreadsheets, Obsidian Markdown Vault `.zip`, and Printable Life Book `.html`.

---

## Documentation (`/docs` & `/docs/v2`)

| Document | Focus |
|---|---|
| [The guide](docs/12-guide.md) | Tips behind the lanterns: where the words live, how they follow the space, what they may promise |
| [Personal OS](docs/personal-os/RELEASE-REPORT.md) | Shell, privacy boundaries, glass fallbacks, Spark and release measurements |
| [Design migration verification](docs/transformation/FINAL-VERIFICATION.md) | Migrated surfaces, retired files, enforcement, test counts, bundle sizes, Spark numbers and live checks |
| [v2.0 Verification & Measurements](docs/v2/06-v2-release-verification.md) | Automated gates, exact bundle sizes, Spark read/write budgets, shipped features & known limits |
| [v2.0 Blueprint (`docs/v2/01`–`05`)](docs/v2/03-bold-life-os-vision-and-feature-catalog.md) | v1.0 audit, competitor teardown, Life-OS vision, Core Integration Fabric & Spark feasibility |
| [v1.0 Architecture & ADRs (`docs/00`–`10`)](docs/10-v1-verification.md) | Foundational principles, plugin contracts, RBAC model, design tokens & v1.0 measurements |

---

## Agent & Contributor Conventions

See [AGENTS.md](AGENTS.md) for strict architectural boundaries, financial integer-math rules, Firestore quota guardrails, security testing mandates, and deployment rules.
