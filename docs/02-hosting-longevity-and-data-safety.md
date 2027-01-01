# 02 — Hosting Longevity, Free-Tier Engineering & Data Safety

> **Goal:** Architect Trifena to operate indefinitely at **$0 extra monthly infrastructure cost** on the **100% no-cost Firebase Spark plan** (Firebase Auth + Cloud Firestore + Firebase Hosting — zero credit card, zero billing risk, permanent $0 tier), while keeping `server/` intact for portability and guaranteeing **zero data loss** even without paid automated cloud backups.

---

## 0. Active $0 Production Target — Firebase Spark Plan

Because the project Google Account is not eligible for Google Cloud Starter Tier, Trifena deploys to the **permanent no-cost Firebase Spark plan** (zero credit card required):

- **Firebase Project & Live Domains:** `trifena-life` (`https://trifena-life.web.app` and `https://trifena-life.firebaseapp.com`).
- **Database Region:** Cloud Firestore in **`asia-south1`** (Spark permanent free quota: 50k reads/day, 20k writes/day, 20k deletes/day, 1 GiB storage, 10 GiB/mo egress).
- **Authentication:** Firebase Authentication with **Google Sign-In** enabled (zero Firebase Analytics / `measurementId` tracking and zero extra CSP domains).
- **Static PWA Hosting:** Firebase Hosting configured in root `firebase.json` (`public: "dist/client"`, Firestore rules/indexes in `firebase/`, SPA rewrite to `/index.html`, COOP `same-origin-allow-popups`, strict CSP matching `server/app.ts`, immutable caching for `/assets/**`, a week for `/art/**`, a month for `/fonts/**`, and `no-cache` for `/sw.js`, `/manifest.webmanifest`, and `/index.html`). Build-time `VITE_FIREBASE_*` config from gitignored `.env.local` is baked into `dist/client/` so static Hosting avoids any `/api/config` round-trip.
- **Deploy Commands:** `npm run deploy:rules` (Firestore rules & indexes) and `npm run deploy:firebase` (full production build + Firestore + Hosting).
- **Server Portability & Optional Zero-Card Upgrade:** `server/` (Hono on Node 22/24) stays intact for portability (Docker / Cloud Run / local Playwright E2E). If Trifena ever needs server-side `/api/*` routes without a credit card, **Cloudflare Pages + Functions** is the preferred optional $0 upgrade path.

---

## 1. Portable Server & Cloud Run Reference (Archived Starter Tier Audit)

Originally evaluated for **Google Cloud Starter Tier** via Antigravity Apps; retained here as reference for `server/` portability if deployed to Cloud Run or self-hosted Node 22/24 containers in the future.

### 1.1 Platform Boundaries & Hard Constraints

| Dimension | Starter Tier Reality | Architectural Implication for Trifena |
|---|---|---|
| **Compute (Cloud Run)** | Single locked region (chosen on first resource creation); **`--max-instances=1`**; scale-to-zero when idle; no Cloud Billing required. | App must boot fast (< 1.5s cold start) and run in a single lean Node.js process. Heavy client-side work stays in the browser/PWA so the 1 Cloud Run instance barely breaks a sweat. |
| **App Service Quota** | Shared Starter Tier service cap (**up to 10 live services** shared across Antigravity Apps / AI Studio; confirm active count before deploying). | Deploy Trifena as **one unified Cloud Run service** (serving both the pre-built PWA static bundle and lightweight `/api/*` endpoints)—never split into multiple microservices. |
| **Direct-Upload (`--no-build`)** | Deploys pre-bundled source/build artifacts directly without running remote Cloud Build. Expects **Node.js 22 or Node.js 24** runtime. | Pre-build the Vite frontend (`dist/client`) and lightweight Node server (`dist/server`) cleanly; zero native C++ addons (`node-gyp`) that could break across macOS ARM64 → Linux x86_64! Pure JS/TS runtime dependencies only. |
| **Network Binding** | Cloud Run injects `PORT` (default `8080`) and routes external traffic into the container. | Server **must** bind strictly to `0.0.0.0:${process.env.PORT ?? 8080}` (never `127.0.0.1` or `localhost`) and expose `GET /healthz` returning `200 OK`. |
| **Domains & Auth Sync** | Provisions an HTTPS **`.cloud.run`** subdomain automatically. | Firebase Auth rejects OAuth popups/redirects unless the exact `.cloud.run` hostname is listed under **Firebase Console → Authentication → Settings → Authorized Domains**. Any subdomain rename must immediately sync this allowlist (part of deploy checklist). |
| **Locked API Surface & IAM** | Only Starter Tier APIs (Cloud Run, Firestore, Firebase Auth, etc.) are enabled; Google manages IAM; no arbitrary Cloud Scheduler / Cloud Tasks / Cloud Storage paid buckets. | Do **not** depend on Cloud Functions Gen 2, Pub/Sub, Cloud Scheduler, or GCS paid buckets. Run scheduled/periodic tasks lazily on user visit or via our single Cloud Run HTTP handler. |
| **`.gcloudignore` Hygiene** | Controls exact files uploaded during deployment. | Must **exclude** `.env`, `.env.local`, `.git/`, `node_modules/` (if remote installs) or dev-only caches, `tests/`, `playwright-report/`, `docs/`, `.firebase/` emulator dumps—while explicitly **including** `dist/`, `package.json`, and `package-lock.json` (careful: do not blindly mirror `.gitignore` if `dist/` is gitignored!). |

### 1.2 Target Delivery Workflow: Local Dev → GitHub → Remote Agent Deploy

```
┌─────────────────────────────────────────────────────────────────────────┐
│ 1. LOCAL DEV (MacBook Apple Silicon)                                    │
│  - Vite HMR + Hono local Node 22/24 server                              │
│  - Firebase Local Emulator Suite (Auth + Firestore + Rules unit tests)  │
│  - Zero production quota burned during dev or testing                   │
└───────────────────────────────────┬─────────────────────────────────────┘
                                    │ git push (feature branch → PR → main)
                                    ▼
┌─────────────────────────────────────────────────────────────────────────┐
│ 2. GITHUB SOURCE OF TRUTH (git@github.com:Jerlshin/Trifena.JG.git)      │
│  - Clean versioned history, CI checks (typecheck, Vitest, rules tests)  │
│  - Never stores secrets (.env gitignored; .env.example committed)       │
└───────────────────────────────────┬─────────────────────────────────────┘
                                    │ Remote Agent pulls repo / deploys
                                    ▼
┌─────────────────────────────────────────────────────────────────────────┐
│ 3. ANTIGRAVITY REMOTE AGENT → CLOUD RUN STARTER TIER                    │
│  - Builds static PWA + server bundle, deploys via direct upload         │
│  - Deploys firestore.rules + firestore.indexes.json                     │
│  - Verifies .cloud.run HTTPS URL + Firebase Auth Authorized Domain      │
│  - Runs live smoke test (signed-out, owner, partner viewer, stranger)   │
└─────────────────────────────────────────────────────────────────────────┘
```

---

## 2. Primary Database Decision: Cloud Firestore vs. Firebase SQL Connect

| Criterion | **Cloud Firestore (Recommended)** | **Firebase SQL Connect (formerly Data Connect)** |
|---|---|---|
| **Free / Starter Tier Longevity** | **Permanent $0 no-cost Spark/Starter allowance** — no time-limited trial, no auto-archival, no auto-pause. | Spark plan enforces a **90-day trial** after which the underlying Cloud SQL instance is **archived** unless upgraded to Blaze (~$9.37+/mo). |
| **Free Quotas** | **1 GiB** storage · **50,000 reads/day** · **20,000 writes/day** · **20,000 deletes/day** · **10 GiB/mo egress**. | Spark trial caps at **8,200 ops/day** and **330 MiB/day egress**; Blaze required for ongoing production use. |
| **Cold Starts & Latency** | Serverless managed NoSQL; consistently **< 50–150 ms** warm/cold with zero DB wake-up penalty. | Starter/Developer scale-to-zero PostgreSQL incurs multi-second cold wake latency or requires persistent VM billing. |
| **Plug-and-Play Plugin Schema** | **Native fit.** Each plugin owns typed documents with `schemaVersion` and flexible settings payloads without risky DDL `ALTER TABLE` locks across optional modules. | Rigid GraphQL/SQL schema requires centralized schema migrations every time a plugin adds an optional field or new module. |
| **Offline PWA & Real-Time Sync** | **First-class built-in SDK:** `persistentLocalCache` (IndexedDB) + automatic offline write queue + real-time `onSnapshot` listeners across phone/tablet/laptop. | No built-in offline write reconciliation queue or native real-time push subscriptions; would require hand-rolling a sync engine. |
| **Security Enforcement** | Declarative **`firestore.rules`** enforce owner isolation, circle RBAC, and immutable financial fields directly at the database boundary (testable locally with Emulator Suite). | Relies on GraphQL `@auth` directives; less mature local security testing story for dynamic custom-scope per-item sharing. |
| **Financial Ledger Math** | Requires disciplined design (integer minor units + `runTransaction` + pre-computed monthly `rollups`), since Firestore lacks SQL `SUM() GROUP BY`. | Native SQL `SUM`/`GROUP BY` and ACID joins are effortless (biggest advantage of SQL). |
| **Backups / PITR (Free Tier)** | **Gap:** Managed scheduled exports and Point-in-Time Recovery (PITR) require Blaze + paid GCS bucket. | Managed SQL backups also require Blaze/Cloud SQL billing. |

### Recommendation: **Cloud Firestore** (Primary Store) behind a Clean Repository Abstraction

**Why Firestore wins decisively for Trifena:**
1. **True $0 longevity** — zero 90-day archival cliff and zero auto-pausing database sleep delays.
2. **Offline-first PWA superpower** — IndexedDB cache + offline mutation queue + multi-device real-time sync come free out of the box.
3. **Plugin modularity** — each plugin evolves its own versioned document shapes independently.
4. **How we neutralize Firestore's two weaknesses:**
   - *Aggregations & Ledger Math:* Store all money in **integer minor units**, enforce atomic writes via `runTransaction`/`writeBatch`, and maintain pre-computed **`rollups`** documents (monthly wallet/category totals, weekly habit summaries) so dashboards read **1–3 rollup documents** instead of scanning thousands of rows.
   - *No Free Automated Cloud Backups:* Build **Zero-Data-Loss safeguards** (Section 4) into Phase 1, including 1-click full JSON/CSV export, encrypted snapshots, soft-delete tombstones, and monthly user backup reminders.

---

## 3. Account Eligibility Checklist & Portable Exit Plan

### 3.1 Starter Tier Pre-Flight Eligibility Checklist (Verify Before Phase 1 Deploy)
- [ ] **Personal Google Account** (not a Workspace-managed corporate/edu account with restricted GCP org policies).
- [ ] **Active Paid Google AI Pro** (or Ultra) subscription on that account.
- [ ] **No prior Cloud Billing account** linked to the target Starter Tier project (preserving no-card Starter Tier eligibility).
- [ ] **Region Selection Locked Wisely:** Pick the region closest to primary users (e.g., `europe-west1` / `europe-west3` or `us-central1` depending on user location) on the **very first** deploy, because Starter Tier pins all services to that region.
- [ ] **Active Service Headroom:** Confirm fewer than 10 live Starter Tier services exist on the account before provisioning Trifena.

### 3.2 Portable Exit Plan (Surviving Policy or Host Changes)
Trifena must never be trapped inside Firebase/GCP. Two architectural rules make migration a weekend task rather than a rewrite:

1. **Repository Interface Boundary (`src/core/data/DataStore.ts`):** UI components and plugins **never** import `firebase/firestore` directly. Every plugin talks to typed repository interfaces (`EntryRepository`, `LedgerRepository`, `CircleRepository`, `ConfigRepository`). Only `src/adapters/firestore/` touches the Firebase SDK.
2. **Standard Portable Export Schema (`trifena-backup-v1.json`):** Every user or circle can export their entire universe to clean, documented JSON (and CSV/Markdown) at any moment.

**Pre-vetted $0 / Low-Cost Exit & Optional Server Upgrade Targets:**
- **Frontend PWA + Optional Server Routes (Zero Credit Card):** **Cloudflare Pages + Functions** (unlimited static bandwidth + free serverless functions if Trifena ever needs `/api/*` routes beyond static Firebase Hosting).
- **Standalone Node / Container Runtime:** Self-hosted Docker container or Cloud Run (`server/` Hono Node 22/24 server runs identically anywhere).
- **Database + Auth Replacement:**
  - *Option A (Self-Hosted Single Binary):* **PocketBase** (SQLite + built-in Auth + real-time subscriptions + S3/local backup) on a $0 Oracle Always Free ARM VM or home Raspberry Pi / mini-PC.
  - *Option B (Managed Free Cloud):* **Turso (libSQL)** or **Cloudflare D1** + **Better Auth** (no 30-day DB expiry; avoids Supabase's 7-day inactivity pause).

---

## 4. Zero-Data-Loss Architecture

Because Spark/Starter Tier Firestore does not provide free automated cloud backups or PITR, Trifena implements **six concentric layers of data protection**:

### Layer 1 — Universal Schema Versioning & Forward Migrations
Every document stored in Firestore carries:
```ts
{
  schemaVersion: 1,       // Monotonic integer per entity/plugin
  pluginId: 'money',      // Owning module namespace
  createdAt: Timestamp,
  updatedAt: Timestamp,
  revision: 1             // Optimistic concurrency counter
}
```
When a plugin upgrades (`schemaVersion: 1 → 2`), its registered `migrationHooks` upcast documents deterministically on read (lazy read-repair) and offer a batched one-click upgrade during import/maintenance—never silently dropping unknown fields.

### Layer 2 — Soft Deletes & 30-Day Trash Retention
- User "Delete" actions **never** execute an immediate Firestore `deleteDoc`.
- Instead, documents are patched with:
  ```ts
  {
    deletedAt: Timestamp,
    deletedBy: uid,
    purgeAfter: Timestamp // default: deletedAt + 30 days
  }
  ```
- Active queries filter `deletedAt == null`. A **Trash / Recently Deleted** screen in Core Shell lets users restore any deleted habit, note, task, or verse collection with one tap—and explicitly *"Empty Trash"* when desired.

### Layer 3 — Immutable Append-Only Financial Audit Trail
- Financial `transactions` follow double-entry / accounting discipline:
  - Creating a transaction writes the transaction + atomically updates wallet balance + monthly rollup inside a single `runTransaction`.
  - "Editing" an amount, currency, or split **does not overwrite history silently**: it either appends an immutable `auditLogs` entry recording the exact `before`/`after` snapshot (with actor UID & timestamp), OR—for reconciled/settled entries—creates a **reversal entry + corrected entry** pair so balances can always be recomputed from genesis to prove zero drift.
  - A built-in **"Reconcile Ledger"** check in Settings can re-sum every wallet from its immutable transaction log on demand and flag any discrepancy immediately.

### Layer 4 — Full-Fidelity Export & Verified Round-Trip Import (Phase 1 Requirement)
Available per **Personal Space** and per **Shared Circle** (where user has `owner`/`admin` role):
- **Full JSON Archive (`trifena-backup-YYYY-MM-DD.json`):** Contains manifest metadata (`appVersion`, `exportedAt`, `scope`, `sha256Checksum`), enabled plugin configs, circles/memberships metadata, and every plugin's records via each plugin's `exportAdapter`.
- **Optional Encrypted Archive (`.trifena.enc`):** Client-side zero-dependency encryption via browser **Web Crypto API** (`PBKDF2-SHA256` 310,000 iterations + `AES-256-GCM`) using a user-supplied passphrase—safe to drop into Google Drive, iCloud, or USB cold storage.
- **Human-Readable Exports:**
  - Finance → clean RFC-4180 **CSV** (date, wallet, type, category, minor/major amount, currency, frozen FX rate, display currency equivalent, split metadata, notes).
  - Notes & Journal → zipped **Markdown (`.md`)** with YAML frontmatter.
  - Habits & Tasks → **CSV** logs.
- **Verified Round-Trip Import (`importAdapter`):**
  1. Validates JSON schema & SHA-256 integrity checksum.
  2. Runs `migrationHooks` if importing an older backup version.
  3. Shows a **Dry-Run Diff Preview** (*"Will add 142 transactions, skip 18 existing IDs, update 3 notes"*).
  4. Supports idempotent modes (`skip_existing` default, `merge_newer`, or `restore_to_new_space`) so importing twice never duplicates data.

### Layer 5 — Local IndexedDB Offline Cache & Sync Clarity
- Firestore initializes with `initializeFirestore(app, { localCache: persistentLocalCache({ tabManager: persistentMultipleTabManager() }) })`.
- Every read hits local IndexedDB immediately; writes queue locally when offline and replay automatically on reconnect.
- A persistent, calm **Sync Status Indicator** in the shell header/drawer shows exact state:
  - `Synced` (subtle check)
  - `Syncing…` (pending local writes > 0)
  - `Offline · 3 changes saved locally` (amber pill; blocks nothing)
  - `Sync attention needed` (actionable retry / conflict view)

### Layer 6 — Gentle Automated User Backup Reminders
- Core Shell tracks `lastBackupExportedAt` in user preferences.
- If **≥ 30 days** (configurable: 14 / 30 / 90 days / off) have passed since the last export—or before major schema migrations—a non-intrusive card appears in the Sunday Digest / Settings: *"Your last portable snapshot was 32 days ago — Save a 2-second backup to your device."*

---

## 5. Free-Tier Quota Budget & Anti-Blowup Guardrails

Firestore Spark/Starter Tier hard daily caps: **50,000 reads/day · 20,000 writes/day · 20,000 deletes/day · 1 GiB storage · 10 GiB/mo egress**. Hitting a hard limit triggers `ResourceExhausted` until midnight Pacific Time (no surprise bill, but temporary outage).

### 5.1 Realistic Usage Estimates

Assumptions per active daily user: opens app 6 times/day across phone & laptop, logs 5 habit toggles, 3 tasks, 3 expenses, 1 journal/note edit, views Dashboard + Analytics once.

| Metric | **2 Users (Launch Pair)** | **10 Users (Small Circle)** | **50 Users (Extended Community)** | **Spark Hard Limit** | **50-User Utilization** |
|---|---|---|---|---|---|
| **Document Reads / Day** | ~320 – 700 | ~1,600 – 3,500 | ~8,000 – 17,500 | 50,000 / day | **16% – 35%** (Safe) |
| **Document Writes / Day** | ~80 – 180 | ~400 – 900 | ~2,000 – 4,500 | 20,000 / day | **10% – 22.5%** (Safe) |
| **Document Deletes / Day** | ~5 – 20 | ~25 – 100 | ~125 – 500 | 20,000 / day | **< 2.5%** (Safe) |
| **Storage Growth / Year** | ~4 – 8 MB / yr | ~20 – 40 MB / yr | ~100 – 200 MB / yr | 1,024 MB (1 GiB) | **~15% after 1 yr** (~5 yr runway!) |
| **Network Egress / Month** | ~15 – 40 MB / mo | ~75 – 200 MB / mo | ~375 MB – 1.0 GiB / mo | 10 GiB / mo | **< 10%** (Safe) |

> *Why reads stay ~160–350/user/day instead of 5,000/user/day:* IndexedDB cache serves repeat views locally, monthly `rollups` compress 300 transactions into 1 document read, and listeners are strictly scoped to the active route.

### 5.2 Mandatory Engineering Guardrails (Enforced via Code Review & Emulator Tests)

1. **Zero Unbounded Queries:** Every Firestore collection query **must** specify `.limit(N)` (default page size `25–50`) and cursor pagination (`startAfter(lastDoc)`). Never `getDocs(collection(db, 'transactions'))` outside explicit Backup Export.
2. **Pre-Computed Rollup Documents (`rollups`):**
   - Finance monthly totals (`rollups/money_{scopeId}_{YYYY-MM}`): updated atomically inside the same `runTransaction` that writes a transaction. Rendering a 12-month cashflow chart costs **12 document reads** instead of 3,600!
   - Habit monthly completion map (`rollups/habits_{uid}_{YYYY-MM}`): stores a compact day-keyed map (`{ "2026-12-01": { done: 4, total: 5, skipped: 1 } }`) — rendering a full-year heatmap costs **12 document reads**!
3. **Strict Listener Lifecycle:**
   - Attach `onSnapshot` **only** for enabled plugins and **only** for the currently visible view (plus a tiny 1-doc listener on the user's config & active circle notifications).
   - Unsubscribe immediately on route unmount or when a plugin is toggled OFF.
   - Use `getDocsFromCache` / `getDocFromCache` fallback + `updatedAt > lastSyncCursor` delta queries for infrequently changing catalogs (tags, categories, verse collections).
4. **Write Debouncing & Batching:**
   - Notes / Journal rich text autosaves on a **1,500 ms trailing debounce** (plus flush on blur/visibilitychange)—typing a 500-word reflection writes **2–4 times**, not 500 times.
   - Reordering Bento widgets writes **1 single layout document** on drag-end, not per frame.
5. **Document Size Discipline:**
   - Keep individual documents well under 50 KB (Firestore max is 1 MiB). No base64 images inside Firestore docs in v1.
6. **Emulator Quota Instrumentation:**
   - Phase 2+ CI tests track exact read/write counts per user journey against the Firestore Emulator and fail builds if opening the Dashboard exceeds **25 reads** on cold cache!

---

## 6. Zero-Cost FX Exchange Rates Strategy (Multi-Currency Finance)

Trifena's multi-currency finance plugin requires reliable daily FX rates for **$0, zero API keys, and zero credit cards**, with graceful offline resilience.

### 6.1 Public FX Source Evaluation

| Source | Cost & Auth | Currency Coverage | Update Cadence | Historical Data | Limits & Licensing | Role in Trifena |
|---|---|---|---|---|---|---|
| **Frankfurter (`api.frankfurter.dev/v2`)** | $0 · No API key · No credit card | ~30–60+ major global currencies (blended ECB + central banks) | Daily (~16:00 CET business days) | Yes (back to 1999) | Fair-use anti-abuse only; open-source; no attribution required | **Primary source** for major currencies (USD, EUR, GBP, INR, JPY, CHF, CAD, AUD, SGD, etc.) |
| **`@fawazahmed0/currency-api` (`exchange-api` via jsDelivr CDN + Cloudflare Pages mirror)** | $0 · No API key · No credit card | **200+ fiat currencies** (plus metals/crypto) | Daily static JSON snapshots | Yes (date-versioned URLs) | CDN-backed static JSON; no strict per-IP quota; MIT/CC0 open data | **Secondary / Fallback source** (fills currencies absent from ECB/Frankfurter, e.g., AED, SAR, PKR, LKR, NGN, VND) |
| **ExchangeRate-API Open (`open.er-api.com`)** | $0 · No API key | ~160+ fiat currencies | Once per day | Limited on open tier | Throttled (429 / 20-min cooldown if spammed); **requires visible attribution** | **Emergency Tertiary Fallback** (only if both primary & secondary fail; renders subtle attribution note if active) |

### 6.2 Lazy-Fetched Daily FX Pipeline & Offline Guarantee

> **No Scheduled Cron Job or Paid Server Required on Firebase Spark:** FX rates are fetched **lazily on the first request of each UTC calendar day** when `/fxRates/{YYYY-MM-DD}` is absent, cached in Firestore for all users, and gracefully fall back to the latest cached rate or manual override if upstream providers fail.

```
User logs EUR expense (Display currency: INR)
  │
  ▼
1. Check local IndexedDB cache for fxRates/{UTC_YYYY-MM-DD}
  │ (miss)
  ▼
2. Check Firestore shared doc: /fxRates/{UTC_YYYY-MM-DD}  (1 read — shared across ALL users!)
  │ (miss — first user request of that UTC calendar day)
  ▼
3. Phase 3 Client-Side Lazy FX Fetch (Firebase Spark — zero server & zero cron!):
   ├─ Authenticated client fetches CORS-enabled Frankfurter v2 (base: EUR) + merges missing ISO codes from fawazahmed0 CDN (`cdn.jsdelivr.net`, already allowed in CSP `connect-src`)
   ├─ Normalizes rates to 6-decimal integer micro-rates relative to EUR
   ├─ Writes schema-validated `/fxRates/{UTC_YYYY-MM-DD}` once globally for that UTC day (1 write/day across all users!)
   ├─ Optional server proxy (`GET /api/fx/latest` via Hono or Cloudflare Pages Functions) remains supported if server routes are added later
   └─ Falls back cleanly to most recent stored `/fxRates` doc (or manual override) if upstream APIs are unreachable
  │
  ▼
4. Client freezes fxSnapshot on the transaction document:
   {
     txDate: "2026-12-29",        // Plain user-local calendar date (YYYY-MM-DD), never shifted by UTC!
     txTimezone: "Europe/Berlin", // Actor's IANA timezone
     txCurrency: "EUR",
     txMinorUnits: 450,           // €4.50 (exponent 2 via ISO-4217 currency map)
     displayCurrency: "INR",
     fxRateMicros: 90425000,      // 90.425000 INR per 1 EUR (stored as integer * 1e6)
     fxDate: "2026-12-29",
     fxSource: "frankfurter",     // or "manual_override"
     convertedMinorUnits: 40691   // ₹406.91 frozen at entry time
   }
```

### Key Safeguards
- **Zero cron dependency; at most 1 lazy upstream fetch per UTC calendar day globally**, regardless of whether Trifena has 2 users or 50 users.
- **Zero historical drift:** Because `fxSnapshot` is frozen onto each transaction at creation time, your March budget never mysteriously changes in November when EUR/USD moves.
- **Manual Rate Override:** When traveling (e.g., bank card charged an exact conversion rate or airport cash exchange), the user can override the FX rate or exact converted amount right inside the Quick-Add sheet (`fxSource: "manual_override"`).
- **Full Offline Operation:** If completely offline, Trifena uses the latest cached FX table in IndexedDB, tags `fxProvisional: true` if > 3 days stale, and allows effortless manual override or optional refresh when back online.
