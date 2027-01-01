# 06 — Tech Stack & Architecture Decision Records (ADRs)

> **Engineering Bias:** Lean bundles, strict TypeScript, zero native-addon build friction, instant offline-first PWA navigation, sub-1.5s Cloud Run cold starts on Node.js 22/24 `--no-build` direct upload, and clean module boundaries so Trifena stays maintainable for years.

---

## Summary Stack Table

| Layer | Recommended Choice | Key Reason |
|---|---|---|
| **Language** | TypeScript 5.x (`strict: true`, `noUncheckedIndexedAccess: true`) | End-to-end safety across plugins, integer money types, and schemas |
| **Frontend Framework** | React 19 + Vite 6 | Fast HMR, mature lazy-splitting (`React.lazy`), massive a11y ecosystem |
| **Routing** | TanStack Router | 100% type-safe routes, dynamic plugin route mounting, zero SSR offline friction |
| **PWA & Offline Shell** | `vite-plugin-pwa` with our own worker in `src/worker` (Workbox modules) + Web App Manifest | Precached app shell, offline start, safe-area standalone installability |
| **Cloud Run Server Runtime** | **Hono** + `@hono/node-server` on **Node.js 22/24 LTS** | < 150ms cold start, pure JS, binds `0.0.0.0:${PORT:-8080}`, portable anywhere |
| **Primary Database & Auth** | Cloud Firestore + Firebase Auth (via Repository Adapter) | Permanent $0 Spark/Starter tier, native IndexedDB cache, real-time sync, declarative rules |
| **State & Server Cache** | TanStack Query v5 + Zustand | Clean split between cached persisted data and lightweight shell UI state |
| **Styling & Primitives** | Own design system (`src/design-system`) on the Tailwind CSS v4 theme and reset + Radix UI + `cmdk` + `@dnd-kit` + Lucide Icons | Semantic CSS token theming, WCAG AA keyboard/ARIA primitives, accessible drag-and-drop |
| **Charts & Viz** | Recharts (lazy-loaded in Finance/Analytics) + Custom Lightweight SVGs | Theme-native tooltips, multi-currency formatting, zero Core Shell bloat |
| **Validation & Quality** | Zod + Biome + `dependency-cruiser` + Vitest + Playwright + Firebase Emulator | Runtime schema validation, strict plugin import boundaries, automated rules & mobile tests |

---

## ADR-001: Frontend, Build Pipeline & Cloud Run Server Runtime

- **Status:** Accepted (Phase 0 Approved)
- **Context:** Trifena must operate offline-first as an installable PWA across phone/tablet/desktop AND deploy smoothly to Google Cloud Starter Tier Cloud Run (`--max-instances=1`, `--no-build` direct upload, Node.js 22/24, listening on `0.0.0.0:${PORT:-8080}`).
- **Options Considered:**
  1. **Vite 6 + React 19 SPA/PWA + Lightweight Hono Node.js 22/24 Server (Recommended)**
     - *Pros:* True offline-first PWA (Workbox precaches app shell; all route transitions execute locally at 0ms); tiny server footprint (< 1 MB JS, < 150ms Cloud Run cold start); zero native C++ addons; trivial exit portability (`dist/client` → Cloudflare Pages, Hono → Cloudflare Workers/Docker).
     - *Cons:* No public SEO SSR (irrelevant—Trifena is a strictly private, auth-gated personal OS).
  2. **Next.js (App Router, Standalone Output)**
     - *Pros:* Popular full-stack defaults.
     - *Cons:* Heavy standalone bundle (~80–150 MB), slower cold starts on 1-instance Cloud Run, React Server Component (RSC) navigations fight offline-first PWA resilience, adds complexity for zero benefit on a private authenticated app.
  3. **SvelteKit**
     - *Pros:* Tiny bundles, crisp ergonomics.
     - *Cons:* Smaller ecosystem for complex accessible primitives (`cmdk`, `@dnd-kit`, mature markdown block editors, Recharts) and higher switching friction across AI coding agents.
- **Decision:** Adopt **Option 1 — Vite 6 + React 19 + TanStack Router + Hono (`@hono/node-server`) on Node.js 22/24**.
  - The Hono server serves pre-built `dist/client` static assets (with immutable cache headers for hashed assets and `no-cache` for `sw.js`/`index.html`), strict security headers (CSP, `X-Frame-Options: DENY`, `Referrer-Policy: no-referrer`), `GET /healthz`, `GET /api/fx/latest`, and rate-limited `POST /api/invites/validate`.

---

## ADR-002: Persistence & Repository Abstraction

- **Status:** Proposed
- **Context:** Must sustain $0 extra monthly cost indefinitely (no 30/90-day DB expiry, no auto-pausing primary DB), support offline reads/writes, real-time couple sync, granular per-module RBAC, and painless portability if platform rules ever change.
- **Decision:** Use **Cloud Firestore** as the primary backing store, wrapped strictly behind typed interfaces in `src/core/data/repositories/`.
  - **Hard Boundary Rule:** Only `src/adapters/firestore/` imports from `firebase/firestore` or `firebase/auth`.
  - **Testing Bonus:** `src/adapters/memory/` implements the exact same repository interfaces in memory so plugin unit tests run in milliseconds without network or emulator startup.
  - **Offline Engine:** Initialize Firestore with `persistentLocalCache({ tabManager: persistentMultipleTabManager() })`.

---

## ADR-003: State Management & Data Fetching Architecture

- **Status:** Proposed
- **Context:** Combining real-time Firestore listeners, IndexedDB offline cache, optimistic writes, and rich Bento/drawer UI state easily turns into tangled spaghetti if mixed in a single store.
- **Decision:** Enforce a clean **two-store separation**:
  1. **Persisted Domain Data → TanStack Query v5 + Scoped Firestore Subscription Bridge:**
     - Queries fetch through repository interfaces (hitting Firestore's local cache first).
     - Real-time views (e.g., active Today habits, active shared circle wallet) subscribe via a thin `useScopedLiveQuery` hook that updates TanStack Query's cache and **automatically unsubscribes** on unmount or plugin disable.
     - Mutations use `useMutation` with optimistic cache patching + automatic rollback on error + Undo toast emission.
  2. **Ephemeral Core Shell & UI State → Zustand (`src/core/state/`):**
     - Holds `activeSpace` (`personal` vs `circle` vs `partnerSharedView`), `isSidebarOpen`, `inspectorPayload`, `quickCaptureOpen`, `commandPaletteOpen`, `syncStatus` (`synced` / `syncing` / `offline` / `error`), and `toasts`.

---

## ADR-004: Styling, Accessible Primitives, Motion & Icons

- **Status:** Proposed
- **Context:** Trifena needs a bespoke calm visual identity (*Linen & Ink* default), zero corporate admin-template feel, effortless Light/Dark/Accent switching, WCAG 2.1 AA accessibility, and mobile-native drawer ergonomics.
- **Decision:**
  - **Styling:** *Since the design migration of December 2026 the app generates no Tailwind utilities. It uses the theme and reset only, and every class comes from `src/design-system`.* Originally: **Tailwind CSS v4** driven by semantic CSS custom properties (`--bg-canvas`, `--bg-surface`, `--text-primary`, `--accent`, `--status-shared`, etc.).
  - **Headless UI Primitives:** **Radix UI** (`Dialog`, `Popover`, `DropdownMenu`, `Tabs`, `Switch`, `Tooltip`, `AlertDialog`, `Select`) + **`cmdk`** for the `Cmd+K` Command Palette + lightweight mobile bottom sheet primitive (`vaul` or Radix Dialog sheet).
  - **Drag-and-Drop (Bento Canvas):** **`@dnd-kit/core` + `@dnd-kit/sortable`** — lightweight, mobile touch-sensor ready, full keyboard reordering accessibility.
  - **Icons:** **`lucide-react`** — tree-shakeable, consistent stroke weight, clean minimal look.
  - **Motion:** Pure CSS transitions for micro-interactions + optional lazy-loaded **`motion/react` (`LazyMotion`)** strictly for layout/sheet physics; globally respects `prefers-reduced-motion`.

---

## ADR-005: Charting & Data Visualization

- **Status:** Proposed
- **Context:** Money Management and Unified Analytics require clean, responsive, interactive cashflow bars, category breakdowns, net-worth lines, sparklines, and habit heatmaps with custom multi-currency tooltips—without bloating the Core Shell bundle.
- **Options Considered:**
  1. **Recharts (lazy-loaded inside `money` & `analytics` chunks) + Zero-Dependency Custom SVG for Sparklines & Heatmaps (Recommended)**
     - *Pros:* Idiomatic React JSX tooltips (trivial to format `€42.50 · ₹3,843 at 2026-12-29 ECB rate`), responds natively to CSS theme variables, clean responsive resizing, zero cost for users who keep Finance/Analytics disabled.
     - *Cons:* Medium chunk size (~60 KB gzipped), mitigated completely by lazy-loading only on routes/widgets that render charts.
  2. **Apache ECharts:** Ultra-powerful, but heavy (~160–250 KB gzipped) and canvas-based tooltips require more glue to match custom React design tokens.
  3. **Visx / D3 raw:** Maximum flexibility, but slower engineering velocity for standard personal finance charts.
- **Decision:** **Recharts** (strictly lazy-loaded in chart-bearing plugins) + **custom minimal SVG components** (`src/core/ui/charts/`) for Habit Consistency Rings, 30-Day Sparklines, and Calendar Heatmaps (< 3 KB total).

---

## ADR-006: Validation, Code Quality, Testing & Security Gates

- **Status:** Proposed
- **Decision:**
  - **Runtime Schema Validation:** **Zod** validates all Firestore boundary reads/writes, plugin `settingsSchema`, API request/response payloads, and Backup Import files.
  - **Linting & Formatting:** **Biome** (fast unified lint + format) paired with **`dependency-cruiser`** rules in CI that **fail the build** if:
    - Any file outside `src/adapters/firestore/` imports `firebase/*`.
    - Any file inside `src/plugins/<A>/` imports from `src/plugins/<B>/`.
    - Any financial calculation imports floating-point helpers instead of `src/core/money/minorUnits.ts`.
  - **Unit & Domain Tests:** **Vitest** — mandatory coverage for integer minor-unit currency arithmetic, split remainder allocation, FX micro-rate conversion, habit momentum/grace scoring, schema migration hooks, local correlation engine, and JSON backup round-trip fidelity.
  - **Security & Quota Tests:** **Firebase Local Emulator Suite + `@firebase/rules-unit-testing`** — executes the full 9-scenario RBAC security matrix (`docs/04`) plus read/write quota budget checks on every PR.
  - **Cross-Device E2E & Accessibility Tests:** **Playwright** running against three fixed viewport profiles:
    - Desktop (`1440×900`)
    - Tablet (`820×1180`)
    - Mobile PWA (`390×844`, touch enabled, offline network toggle test)
    - Automated **`@axe-core/playwright`** WCAG AA checks on every primary view in both Light and Dark themes.

---

## ADR-007: Modular Repository & Plugin Directory Structure

- **Status:** Proposed
- **Context:** Must keep plugins strictly isolated while remaining simple to build and direct-upload (`--no-build`) as a single Cloud Run Node.js 22/24 service.
- **Decision:** Single TypeScript repository with clean top-level separation between `src/` (PWA client), `server/` (thin Hono Node 22/24 server), `shared/` (isomorphic schemas/types/money math), `firebase/` (rules + indexes), and `tests/`.

```text
Trifena/
├── docs/                          # Phase 0 architecture & product specifications
├── shared/                        # Pure isomorphic TypeScript (zero DOM / zero Node-only deps)
│   ├── money/                     # Integer minor-unit math, ISO-4217 exponents, split allocator
│   ├── schemas/                   # Zod schemas (Backup v1, FX rates, Invites, RBAC scopes)
│   └── types/                     # Shared domain DTOs & permission helpers
├── src/                           # Vite + React 19 PWA Client
│   ├── app/                       # Bootstrap, Router mount, Providers, PWA SW registration
│   ├── core/                      # Core Shell (always active, < 180 KB gzipped target)
│   │   ├── auth/                  # Auth gate, session lifecycle, IndexedDB wipe on sign-out
│   │   ├── backup/                # JSON/CSV export, Web Crypto AES-GCM .enc, round-trip import
│   │   ├── canvas/                # Adaptive Bento grid engine, drag-and-drop layout manager
│   │   ├── circles/               # Invite generator/QR, two-step approval, RBAC matrix UI
│   │   ├── command/               # Cmd+K Command Palette, Quick-Add FAB sheet, Unified Search
│   │   ├── data/                  # Abstract Repository Interfaces (NO Firebase imports!)
│   │   ├── plugins/               # PluginRegistry, Manifest contract, Plugin Manager UI
│   │   ├── state/                 # Zustand shell UI store, Sync status, Undo toast store
│   │   ├── theme/                 # CSS token engine, Light/Dark/Accent switcher
│   │   └── ui/                    # Headless Radix wrappers, calm primitives, SVG sparklines
│   ├── adapters/                  # Concrete Persistence Implementations
│   │   ├── firestore/             # ONLY folder allowed to import firebase/firestore & auth
│   │   └── memory/                # In-memory test adapter for fast deterministic Vitest runs
│   └── plugins/                   # Strictly Isolated Opt-In Domain Plugins (lazy-loaded!)
│       ├── habits/                # manifest.ts, widgets/, routes/, analytics.ts, export.ts
│       ├── tasks/
│       ├── notes/
│       ├── money/
│       ├── scripture/
│       ├── analytics/
│       ├── goals/
│       └── journal/
├── server/                        # Lean Hono Node.js 22/24 Server for Cloud Run (--no-build)
│   ├── index.ts                   # Binds 0.0.0.0:${PORT:-8080}, serves dist/client + /api/*
│   ├── middleware/                # Security headers (CSP), per-UID/IP sliding-window rate limit
│   └── routes/                    # /healthz, /api/fx/latest, /api/invites/validate
├── firebase/
│   ├── firebase.json              # Emulator & rules config
│   ├── firestore.rules            # Deny-by-default RBAC security rules
│   └── firestore.indexes.json     # Composite indexes for paginated scoped queries
├── tests/
│   ├── rules/                     # Firestore Emulator RBAC + immutability + quota tests
│   └── e2e/                       # Playwright Desktop / Tablet / Mobile + offline + axe tests
├── .env.example                   # Placeholder env config (never real secrets)
├── .gcloudignore                  # Direct-upload Cloud Run hygiene (includes dist/, excludes .env/docs)
├── .gitignore
├── AGENTS.md                      # Coding & architectural invariants for agent sessions
└── README.md
```
