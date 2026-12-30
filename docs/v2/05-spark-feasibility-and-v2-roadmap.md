# 05 — Firebase Spark Feasibility, Security Architecture & v2.0–v3.0 Roadmap

> **Reality Check Mandate:** Be wildly ambitious in design, then **ruthlessly honest** about infrastructure math. Trifena's core promise is **$0/month permanent operation on Firebase Spark** (`50,000 reads/day`, `20,000 writes/day`, `20,000 deletes/day`, `1 GiB` total Firestore storage, `10 GiB/month` egress, **0 paid Cloud Functions / Cloud Schedulers**) with an eager shell strictly `< 160 KB` gzipped.

---

## 1. How a 16-Module + Forge Life-OS Fits Effortlessly Inside $0 Spark

Adding 8 new modules plus user-created Micro-Modules sounds like a quota nightmare — *unless* you engineer storage, indexing, and caching explicitly for Firestore's billing model. Five core patterns make v2 **cheaper per interaction** than v1.0:

### 1.1 Fixing v1.0's Read & Write Leaks First (Net Quota Savings!)
Before adding a single new collection, fixing 4 v1 behaviors immediately reclaims quota:
1. **Circle Habits `Group` (`habits/Graphs.tsx:163`):** Replace 14 parallel per-day `summaries` queries with a single monthly packed `circles/{c}/habitSummaryMonths/{YYYY-MM}` document → **14 reads → 1 read** (93% reduction).
2. **Money `Splits` (`money/Money.tsx:830`):** Replace full-history `ledgerMonths` collection scan on every tab visit with an atomically updated `ledgerSplitSummary/current` document (same pattern as `ledgerBalances/current`) → **12–60 reads → 1 read**.
3. **Quick Capture Fan-Out (`core/connections/Spaces.tsx:150`):** Stop flipping all enabled modules to `mode = 'full'` when opening Quick Capture → saves **10–25 reads** per capture session.
4. **Goals Write-on-Render (`goals/Goals.tsx:53`):** Replace silent `useEffect` write-on-mount with lazy dirty-checking only when the user visits Goals or commits an action → eliminates background dashboard writes.

### 1.2 Packed Temporal Rollup Documents (Spark's Superpower)
Mirroring v1's proven `habitRollups`, `journalRollups`, and `ledgerMonths` (with `fieldOverrides: indexes: []` in `firebase/firestore.indexes.json` so map keys never burn index writes or storage!), every dense v2 tracker packs into temporal map documents:

| Data Stream | Packed Collection Path | Packing Granularity | Typical Doc Size | 10-Year Storage (1 User) |
|---|---|---|---|---|
| Habits daily marks *(v1)* | `users/{u}/habitRollups/{YYYY-MM}` | Monthly map | ~3 KB | ~360 KB |
| Journal moods *(v1)* | `users/{u}/journalRollups/{YYYY-MM}` | Monthly map | ~1.2 KB | ~144 KB |
| Money ledger *(v1)* | `{root}/ledgerMonths/{YYYY-MM}` | Monthly map | ~12 KB | ~1.4 MB |
| **Net Worth snapshots *(v2)*** | `{root}/netWorthRollups/{YYYY}` | Yearly map (12 months) | ~2 KB | ~20 KB |
| **Body / Fitness / Care *(v2)*** | `users/{u}/bodyRollups/{YYYY-MM}` | Monthly map | ~4 KB | ~480 KB |
| **People check-in logs *(v2)*** | `users/{u}/peopleRollups/{YYYY}` | Yearly map | ~5 KB | ~50 KB |
| **Home maintenance logs *(v2)*** | `{root}/homeRollups/{YYYY}` | Yearly map | ~4 KB | ~40 KB |
| **Forge Micro-Module logs *(v2)*** | `{root}/customRollups/{modId}_{YYYY-MM}` | Monthly map | ~2 KB / module | ~240 KB / module |
| **All structured items (16 modules)** | `{root}/modules/{p}/items/*` | ~2,500–4,000 items/decade | ~1.5 KB avg | ~4–6 MB |
| **Total 10-Year Power-User Footprint** | — | — | — | **~9–14 MB (< 1.4% of 1 GiB!)** |

### 1.3 Binary-Free Metadata Discipline
Storing photos, voice memos, or PDF warranties in Firestore would obliterate Spark's 1 GiB storage and 10 GiB/month egress within months. **Hard invariant:**
- **Core Spark stores ONLY structured JSON, plain text, and Markdown** (max 40 KB/doc).
- Optional future attachments (receipt photos, appliance PDFs, trip tickets) are classified strictly as **External Reference Links** (Google Drive / iCloud / local file URL) or **Future Optional BYOK Storage** — never stuffed as base64 into Firestore.

### 1.4 Local IndexedDB Secondary Index (0-Read Search, Backlinks & Timeline)
Alongside Firestore's `persistentLocalCache`, Trifena maintains a lightweight client-only IndexedDB database (`trifena_index_v2_<uid>`):
- Whenever a document arrives from Firestore (or is written locally), an incremental hook updates compact records `{ uri, pluginId, title, snippet, tags, areaId, dates[], links[] }`.
- **Omnibox Search, Bidirectional Backlinks, Tag/Area Lenses, and The River (Timeline)** query IndexedDB directly in `< 5 ms` with **0 Firestore reads**.
- Cleared automatically alongside `clearIndexedDbPersistence()` on sign-out (`AGENTS.md §3`).

### 1.5 Projected Daily Firestore Read/Write Budget (v2.0)

| Persona | Enabled Modules | First Dashboard Load | Repeat Dashboard Load | Typical Daily Total (20 opens + 20 actions) | Daily Users Sustained on Spark (50k reads/day) |
|---|---|---|---|---|---|
| **v1.0 Measured Baseline** | 8 modules + 1 circle | 48 reads | 18 reads | ~1,200 reads / ~40 writes | ~35–40 active daily users |
| **v2.0 Minimalist** | 3 modules (Solo) | ~18 reads | ~6 reads | ~400 reads / ~20 writes | ~100+ active daily users |
| **v2.0 Connected Pair** | 8 modules + 1 circle (with v2 Scenes + read-leak fixes) | ~32 reads | ~12 reads | ~850 reads / ~50 writes | ~45–55 active daily users |
| **v2.0 Full Power User** | 12 modules + 2 Forge Micro-Modules + 1 circle (active Scene shows 4–6 widgets!) | ~42 reads | ~15 reads | ~1,150 reads / ~75 writes | ~35–40 active daily users |

*Key Insight:* Because **Scenes (Context Modes)** display only the 4–6 widgets relevant to *Morning*, *Deep Work*, or *Evening* (instead of mounting all 14 enabled modules' widgets at once!), a 14-module power user actually consumes **fewer** dashboard reads in v2 than an 8-module user did in v1!

---

## 2. Eager Bundle Size Strategy (`< 160 KB` Gzipped Ceiling)

v1.0 ships a **`134 KB` gzipped** eager shell (headroom: `26 KB` under the `160 KB` v2 target, `46 KB` under v1's `180 KB` limit).

| Delta | Item | Estimated Gzip Impact |
|---|---|---|
| Baseline | Trifena v1.0 eager shell (`2914f30`) | `134.0 KB` |
| **Savings** | Drop `domMax` from `Tabs` in `Surface.tsx` (unify on `domAnimation`) | **−12 to −15 KB** |
| **Addition** | Deep-link router upgrades + Right Inspector shell | `+3.5 KB` |
| **Addition** | Universal Omnibox core + synchronous manifest matchers | `+4.0 KB` |
| **Addition** | Scenes switcher + Life Areas taxonomy + Sub-feature helpers | `+3.5 KB` |
| **Addition** | Local IndexedDB secondary index wrapper (pure Web IDB API, zero Dexie bloat) | `+3.0 KB` |
| **Addition** | Local Event & Automation Bus core (rules UI lazy-loaded!) | `+2.5 KB` |
| **Projected v2.0 Eager Shell** | **Total eager shell** | **~135–139 KB gzipped** *(well under 160 KB!)* |

**Everything heavy stays strictly lazy-loaded (`0 KB` until visited or enabled):**
- Live Markdown Editor upgrade (`notes` chunk): `~14–18 KB` lazy
- Each Tier 2 module (`rhythm`, `body`, `people`, `travel`, `home`, `library`, `decisions`, `hearth`): `~6–16 KB` lazy each
- **The River** Timeline & Story Mode route: `~10 KB` lazy
- **Trifena Forge** Studio Builder UI + Generic Micro-Module Runtime: `~15 KB` lazy (0 KB unless user creates a micro-module)
- **Life Book / Markdown Vault Exporter** (uses tiny streaming zip builder only on click): `~8 KB` lazy
- **Optional BYOK AI Reflection Adapter** (Wave 4): `~9 KB` lazy (0 KB unless explicitly opted in)

---

## 3. Master Feasibility, Quota & Security Matrix

**Infrastructure Fit Legend:**  
- `Native $0 Spark` — Persisted in Firestore Spark with bounded queries / packed rollups; 0 server functions.  
- `Local-First / Client Compute` — Runs purely in browser CPU / IndexedDB / Web APIs (`0` extra Firestore cost).  
- `Optional BYOK / Future Tier` — Zero impact on $0 core; user supplies external API key or storage link only if opted in.

| Feature / Module | Infrastructure Fit | Firestore Read / Write / Storage Impact | Lazy Chunk | RBAC & Security Model Impact |
|---|---|---|---|---|
| **v1 P0/P1 Refinements** (Mobile nav, Habits grouping/Weekdays fix, Tasks overdue/NL, Deep links, Trash purge, FX 32-currency bands) | `Native $0 Spark` + `Local-First` | **Net negative reads** (fixes 14-read circle storm, Splits scan & capture fan-out); adds guarded `allow delete` only when `deletedAt != null`. | Shell neutral (~136 KB) | Tightens `fxRates` bands across all 32 currencies; preserves soft-delete invariant via `deletedAt != null` delete guard. |
| **Core Fabric:** Omnibox, Backlinks v2 (IDB), Life Areas, Scenes, Sub-Feature Toggles, Inspector | `Local-First` + `Native $0 Spark` | Scenes/Areas/Sub-features live inside existing `preferences` & `moduleConfigs` docs (**0 extra docs/reads**); IDB index = **0 reads**. | `+14 KB` shell (offset by `−13 KB` `domMax` removal) | Zero cross-space leakage; IDB index strictly keyed by `uid` and wiped on sign-out. |
| **The River** (Unified Timeline & Story Mode) | `Local-First` + `Native $0 Spark` | Reads existing cached rollups + IDB index (**0–4 reads** per month scrubbed). Story Mode chapters save as lightweight Notes/River items. | `~10 KB` lazy | Strictly scoped to active `space.root`; respects `effectiveScope` per module. |
| **Local Automations** (Rhythms & Triggers) | `Local-First` + `Native $0 Spark` | Rule definitions stored in `UserPreferences` or 1 doc (`users/{u}/meta/automations`, 1 read). Evaluated purely client-side with loop/cooldown guards. | `~2.5 KB` bus + `~8 KB` editor lazy | Never bypasses RBAC; actions execute through the exact same `repo.write()` permission path. |
| **Energy-Adaptive Day Scaling** (Low-Battery Mode) | `Local-First` | Pure client UI transform + 1 optional boolean in daily state (`0` extra reads). | `~2 KB` inside Habits/Tasks | Personal state only; never exposed to circles. |
| **Tier 1 Elevations** (Live Markdown Notes, Net Worth/Runway/Trip Envelopes, Study Chains & FSRS Memory, Composite Goals, Emotion Compass, Dual-Axis Insights) | `Native $0 Spark` + `Local-First` | Net Worth = 1 doc/year (`netWorthRollups/{YYYY}`); FSRS state = 4 tiny fields on existing verse doc; Insights overlays & runway = 100% client compute. | `+3–8 KB` per existing lazy plugin | Inherits existing per-module rules; `ledgerSplitSummary` follows `ledgerBalances` atomic rule pattern. |
| **`rhythm`** (Time, Agenda & Countdowns) | `Native $0 Spark` + `Local-First` | Items in `modules/rhythm/items` (`dashboardQuery` next 7 days, limit 5). `.ics` import/export is 100% local file parse. | `~12 KB` lazy | `circle_and_grant` (shared anniversaries/countdowns + optional `summary_only`). |
| **`body`** (Fitness, Sleep & Care) | `Native $0 Spark` | Routines in `modules/body/items`; dense daily logs packed into `users/{u}/bodyRollups/{YYYY-MM}` (1 read/month!). | `~14 KB` lazy | **`personal_only` hard lock** in `firestore.rules` (health/symptom data can never be exposed by grants!). |
| **`people`** (Relationships & Memory) | `Native $0 Spark` | Contacts in `modules/people/items`; check-in timestamps packed in `users/{u}/peopleRollups/{YYYY}`. | `~11 KB` lazy | `personal_only` by default; optional `circle` shared family directory (explicit opt-in). |
| **`travel`** (Trips, Itineraries & Packing) | `Native $0 Spark` | Trip hub + itinerary/packing in `modules/travel/items` (text metadata only, 0 binary PDFs). | `~14 KB` lazy | `circle_and_grant` (built for couple/group co-planning!). |
| **`home`** (Chores, Maintenance & Warranties + QR Labels) | `Native $0 Spark` + `Local-First` | Assets & chores in `modules/home/items`; completion history in `{root}/homeRollups/{YYYY}`. QR sheets generated via existing `qrcode.react`. | `~13 KB` lazy | `circle_and_grant` (ideal for household/roommate circles). |
| **`library`** (Books, Media & Learning) | `Native $0 Spark` | Items in `modules/library/items` (bounded pagination). Optional Web Share Target URL capture is local PWA API. | `~11 KB` lazy | `circle_and_grant` (shared book club / couple watchlists). |
| **`decisions`** (Decisions & Principles) | `Native $0 Spark` | Items in `modules/decisions/items` (low volume: ~10–50/yr). Future review dates evaluated locally on session open. | `~9 KB` lazy | `personal_only` for personal decisions; `circle` co-decisions live inside `circles/{c}/modules/decisions/items`. |
| **`hearth`** (Groceries, Meals & Secret Wishlists) | `Native $0 Spark` | Items in `modules/hearth/items` + optional `circles/{c}/wishlistClaims/{itemId}` doc for secret gift claims. | `~14 KB` lazy | `circle_and_grant` + **server-enforced Secret Gift Claim rule**: `wishlistClaims` unreadable to the wishlist item's `recipientUid` until event date! |
| **Trifena Forge** (No-Code Micro-Module Studio) | `Native $0 Spark` + `Local-First` | Definitions stored in `{root}/meta/customModules` (1 doc = up to 20 custom micro-modules!); items in `modules/custom_{id}/items`, daily logs in `customRollups/{id}_{YYYY-MM}`. | `~15 KB` lazy runtime + builder | Generalized `custom_*` regex rule in `firestore.rules` inherits deny-by-default RBAC, schema bounds, max payload size, and `summary_only` safety automatically! |
| **Living Relational Rituals** (Appreciation Jar, Blind Sync, Together Chapters) | `Native $0 Spark` | `circles/{c}/jarNotes/{id}` locked by `unlockAt <= request.time.toMillis()` (exact proven `capsules` rule!). | `~9 KB` lazy | Cryptographic-style server-clock lock (`author == uid() || unlockAt <= request.time.toMillis()`). |
| **Sovereign Archive** (Markdown Vault `.zip` + Print Life Book) | `Local-First` | Runs during user-initiated export (same read count as JSON backup). Pure client-side HTML print CSS + streaming zip. | `~8 KB` lazy | 100% local generation; zero bytes sent to any external server. |
| **Physical Bridges** (QR Stickers, NFC Deep-Link URLs, Web Share Target) | `Local-First` | **0 Firestore cost** — pure deep-link URLs + `manifest.webmanifest` `share_target`. | `~2 KB` | Standard auth + RBAC applies on every deep-link target. |
| **BYOK AI Reflection Adapter** *(Strictly Opt-In)* | `Optional BYOK / Future Tier` | **0 Firestore reads/writes** beyond already-loaded summaries. API key stored locally (never in Firestore!). Direct browser call or local Ollama/WebLLM. | `~9 KB` lazy (0 KB unless opted in) | Explicit **Redaction Preview modal** before every prompt; financial ledger amounts & private journals stripped unless explicitly toggled ON per prompt. |

---

## 4. Generalized Firestore Rules Architecture (Keeping Security Ironclad at 16+ Modules)

In v1.0 (`firebase/firestore.rules:18–19, 98–103`), module IDs are hardcoded in 4 separate lists. Adding 8 modules + Forge micro-modules naively would bloat rules and invite drift.

In v2.0, `firebase/firestore.rules` upgrades cleanly to **Capability-Tier Functions** while staying tiny (`< 18 KB`, well below Firebase's 256 KB limit) and preserving the 10-`get()` evaluation ceiling:

```javascript
// Generalized v2.0 module capability tiers in firestore.rules
function isCustomId(p) {
  return p.matches('custom_[a-z0-9_]{2,24}');
}
function isPersonalOnly(p) {
  // NEVER readable via cross-user grants (hard privacy wall!)
  return p in ['money', 'journal', 'analytics', 'body', 'decisions'];
}
function isStandardModule(p) {
  return p in [
    'habits', 'tasks', 'notes', 'money', 'goals', 'scripture', 'journal', 'analytics',
    'rhythm', 'body', 'people', 'travel', 'home', 'library', 'decisions', 'hearth'
  ] || isCustomId(p);
}
function isCircleShareable(p) {
  return p in [
    'habits', 'tasks', 'notes', 'money', 'goals', 'scripture', 'journal',
    'rhythm', 'people', 'travel', 'home', 'library', 'decisions', 'hearth'
  ] || isCustomId(p);
}
function isGrantablePersonal(p) {
  // Hard wall: personal money, journal, analytics, body, and decisions can NEVER be granted!
  return !isPersonalOnly(p) && (isStandardModule(p));
}
```
Additional clean rules additions for v2:
1. **Guarded Trash Purge:** `allow delete: if own(root, id) && resource.data.deletedAt != null;` — live user records remain **impossible** to hard-delete directly.
2. **Secret Wishlist Claims (`circles/{c}/wishlistClaims/{claimId}`):** `allow get, list: if circleAccess(c, 'hearth', 2) && (resource.data.recipientUid != uid() || resource.data.revealAt <= request.time.toMillis());` — partners literally cannot peek at who claimed their birthday gift!
3. **Appreciation Jar (`circles/{c}/jarNotes/{noteId}`):** Mirrors `capsules` (`resource.data.author == uid() || resource.data.unlockAt <= request.time.toMillis()`).
4. **32-Currency `fxRates` Validation:** Tiered integer sanity bounds covering strong, medium, and weak currency buckets so all 32 currencies are protected on write, paired with client `REFERENCE_EUR_RATES_MICROS` verification.
5. **Mandatory Emulator Suite Expansion:** Expand the 25-test emulator suite to **45+ adversarial scenarios** testing `body` personal lock, `custom_*` isolation, `wishlistClaims` anti-peek, `jarNotes` time-lock, Trash delete-guard rejection on live docs, and 32-currency FX bounds.

---

## 5. Phased Execution Roadmap (Waves 1 → 4)

```mermaid
flowchart LR
    W1["Wave 1 · v1.5\nCraft, Bug Fixes &\nCore Fabric Leap"] --> W2["Wave 2 · v2.0\nTier 1 Elevation +\nRhythm, Body, People"]
    W2 --> W3["Wave 3 · v2.5\nTrifena Forge + Local Automations +\nTravel, Home, Library, Hearth, Decisions"]
    W3 --> W4["Wave 4 · v3.0\nLiving Rituals, Story Mode,\nPhysical Bridges & Optional BYOK"]
```

---

### Wave 1 — v1.5: Craft, Bug Fixes & The Core Integration Fabric
*Goal: Eliminate every v1 bug and friction point, make existing v1 feel unmistakably crafted on phone/tablet/laptop, and lay down the Core Integration Fabric that every future module plugs into.*

- **Scope:**
  1. **All P0/P1 v1 Fixes (`docs/v2/01`):** Fix mobile bottom nav duplicate `Plugins` bug; fix `<Feed>` header DOM leak; keep circles hydrated offline; preserve route on space switch; fix Habits `Weekdays` bug + Morning/Afternoon/Evening grouping + 1-tap Grace Day + circle monthly rollup; fix Tasks overdue widget + `Today` default + task `notes` + rich NL parser; fix `tabular-nums` on `.hero`/`.stat strong`; drop `domMax` from `Tabs` & add `AnimatePresence` sheets; 4-tier button hierarchy; auto-publish `summary_only` counts; 32-currency FX hardening; zero-cron Trash `allow delete` + housekeeping prompt; fix Goals write-on-render.
  2. **Core Fabric Foundations (`docs/v2/04`):**
     - Deep-link URL router (`/p/$pluginId/$tab/item/$itemId`) + Desktop Right Inspector Drawer.
     - Local IndexedDB Secondary Index (`src/core/index/`) powering 0-read global search & fuzzy case-insensitive `[[backlinks]]` with context snippets.
     - **Universal Omnibox (`Cmd+K` / mobile `+`)** with synchronous intent matchers & zero listener fan-out.
     - **Sub-Feature Toggles** inside `ModuleConfig.settings` + `⋯ Customize module` drawer + per-widget Bento `config` + `4x2` size.
     - **Universal Life Areas** + clean pill `<TagInput />`.
     - **Context Modes ("Scenes") v1** (default presets: *Daily*, *Focus*, *Evening*, *Sunday* + custom scenes).
     - **The River v1** (unified chronological stream projecting existing 8 modules via `timelineProvider`).
- **Dependencies:** None (builds directly on `2914f30`).
- **Exit Criteria:** All existing 132+ unit tests & new Fabric tests pass; Firestore Emulator rules suite passes (`30+` tests including FX & Trash delete guard); Playwright Desktop/Tablet/Mobile + axe 0 violations; Eager shell **`< 145 KB` gzip**; Repeat dashboard reads **`≤ 15`**.
- **Estimated Complexity:** **L** (High leverage — transforms the entire feel of the product immediately).

---

### Wave 2 — v2.0: Tier 1 Module Mastery + Signature Expansion (`rhythm`, `body`, `people`)
*Goal: Make the original 8 modules category-best and unlock the 3 highest-daily-frequency new life pillars.*

- **Scope:**
  1. **Tier 1 Elevations:**
     - **Notes v2:** Live Hybrid Markdown editor, cursor-anchored `/` & `[[` popovers, user templates with variables, live Dashboard Scratchpad, proactive unlocked Time-Capsule banner.
     - **Money v2:** Net-worth asset/liability wallets + yearly rollup curve, 90-day cashflow runway + recurring income, transaction `memo` + `#trip` envelopes, merchant quick-fill, saved split presets, O(1) `ledgerSplitSummary`.
     - **Habits v2:** Interactive Routine step-runner with timer, **Energy-Adaptive Low-Battery Mode** (MVH scaling), habit chains, Vacation pause window.
     - **Scripture v2:** Thematic Study Chains, client-side FSRS Verse Memory studio, opt-in Prayer & Intercession list, synchronized circle reading plans.
     - **Goals v2:** Multi-metric composite goals, Horizon Board, `<Related />` backlinks, celebration memory capture.
     - **Journal v2:** *How We Feel*-style two-tier Emotion Compass, clickable Year-in-Pixels, multi-year On-This-Day river, post-reveal Circle Question threads.
     - **Insights v2:** Interactive dual-series correlation proof overlays, multi-metric explorer, Life-Area Balance Radar, 1-tap Save Digest.
  2. **First 3 Tier 2 Modules (Lazy-Loaded, Strictly Opt-In):**
     - **`rhythm`** (Calm Agenda, Time-Blocks, Milestone Countdowns, `.ics` import/export)
     - **`body`** (Workouts, Sleep, Hydration, Care/Symptom factors → feeds Insights correlations; `personal_only` rules lock)
     - **`people`** (Personal CRM, Birthdays, Warmth decay bars, Gift Ideas vault, Interaction notes)
  3. **Generalized Tiered `firestore.rules` v2** + Backup Archive v4 (backward-compatible with v1/v2/v3!).
- **Dependencies:** Wave 1 Core Fabric (`timelineProvider`, `subFeatures`, `IDB index`, `deep links`).
- **Exit Criteria:** Zero `depcruise` violations across 11 plugins; `body` personal-only enforcement verified in emulator; each new module chunk `< 16 KB` gzip; Eager shell `< 150 KB` gzip; 11-module power-user repeat dashboard reads `≤ 18`.
- **Estimated Complexity:** **XL** (can be shipped incrementally per module!).

---

### Wave 3 — v2.5: Infinite Customizability (Trifena Forge + Automations + Household/Life Modules)
*Goal: Deliver "anything in life can live here" via zero-code user micro-modules, local automations, and the full household/exploration suite.*

- **Scope:**
  1. **Trifena Forge (No-Code Micro-Module Studio):** Visual schema builder + ~15 KB generic manifest runtime (`custom_*` namespace in rules) with automatic Bento widgets, Insights correlations, Goals metrics, Timeline projection, and Backup support + curated starter blueprint templates (*Espresso Dial-In*, *Plant Care*, *Car Log*, *Practice Tracker*, *Symptom Diary*).
  2. **Local Automations ("Rhythms & Triggers"):** Declarative rule builder + 10 curated 1-tap recipes (*Morning Routine → Check-In*, *Active Trip → Travel Scene*, *Low Energy → Low-Battery Mode*, *Goal 100% → Memory Capsule*) with loop guards and plain-English run history.
  3. **Remaining 5 Tier 2 Modules:**
     - **`travel`** (3-phase Trip Hubs, Packing templates, Trip Money Envelope bridge)
     - **`home`** (*Tody*-style need-based chores/maintenance + *Homebox*-style warranties/inventory + printable QR bin labels)
     - **`library`** (Books/Media triage queue, mood/pace tags, quotes linked to Notes, shared watchlists)
     - **`hearth`** (Live Shared Groceries, Meal Planner + Recipes, Secret-Claim Circle Wishlists)
     - **`decisions`** (Decision Journal with 6m/1y future hindsight review + Principles + Circle Co-Decisions)
  4. **Appearance Choice:** Optional Direction B (*Studio Glass*) surface theme + Density (`Spacious / Balanced / Compact`) + Font comfort scale.
- **Dependencies:** Wave 1 & Wave 2 (especially generalized `custom_*` rules and `Event Bus`).
- **Exit Criteria:** Forge micro-module passes end-to-end backup/restore, Insights correlation, and RBAC isolation tests; `wishlistClaims` anti-peek rule verified in emulator; Eager shell `< 158 KB` gzip.
- **Estimated Complexity:** **XL** (modular — Forge + Automations can ship independently from individual Tier 2 modules).

---

### Wave 4 — v3.0: Living Relationships, Story Mode, Physical Bridges & Optional BYOK
*Goal: Deliver the unforgettable emotional heirloom layer and optional power-user extensions while keeping the core forever $0 and private.*

- **Scope:**
  1. **Living Relational Rituals ("Us"):** Server-clock-locked **Appreciation Jar**, Blind-Reveal Monthly "State of Us" Sync Check-ins, Shared Countdowns, and auto-woven **Together Chapters**.
  2. **Story Mode & Sovereign Life Archive:** Editorial Life Chapters in *The River*, Annual "Year in Review" interactive magazine, 1-click **Obsidian/Markdown Vault `.zip`** exporter, and print-ready **HTML/PDF Life Book** generator.
  3. **Physical-Digital Bridges:** NFC Scene URL builder (nightstand/fridge/gym workflows) + PWA Web Share Target integration.
  4. **Strictly Optional BYOK AI Reflection Adapter:** Client-side adapter (Gemini / Claude / OpenAI user key stored only in local encrypted browser storage, or local Ollama/WebLLM) with mandatory **Consent Redaction Preview** before any call. `0 KB` loaded unless enabled.
- **Dependencies:** Waves 1–3 (`The River`, `Scenes`, `redactedContextProvider`).
- **Exit Criteria:** `jarNotes` server-clock lock verified in emulator; Markdown Vault `.zip` preserves all `[[wikilinks]]`; BYOK adapter verified 0 network calls & 0 KB loaded when disabled; Eager shell strictly **`< 160 KB` gzip**.
- **Estimated Complexity:** **L**.

---

## 6. Key Technical Risks & Mitigations

| Risk | Why It Matters | Concrete Mitigation |
|---|---|---|
| **Firestore Rules Complexity / 10-`get()` Limit** | Adding Forge `custom_*` + `wishlistClaims` + `jarNotes` could slow or breach rule limits if helper lookups nest. | Keep `circleAccess` / `personalAccess` strictly ≤ 2 `get()` calls; never cross-read module items inside generic rules; enforce automated emulator benchmarks on every rule change. |
| **IndexedDB Drift vs. Firestore Cache** | Local secondary index for search/backlinks could drift after backup restore or multi-device offline edits. | Tag IDB index with `lastSyncedAt` + `schemaVersion`; provide a 1-second background `"Rebuild local index"` self-heal triggered automatically after backup restore or schema bump. |
| **Eager Shell Bundle Creep (> 160 KB)** | Adding Omnibox, Scenes, Inspector, and Router upgrades could push the eager shell past budget. | Reclaim `~13 KB` immediately by dropping `domMax` from `Tabs`; enforce `npm run audit:bundle` with a hard CI gate at `160 KB` gzip; keep all editors, Forge runtime, charts, and exporters lazy. |
| **Configuration Tax / Overwhelm** | Hyper-customizability with 16 modules + Sub-Feature Flags + Scenes + Forge could intimidate new users. | Strict Progressive Disclosure Ladder (`docs/v2/04` §3): Day 1 sees only a 3-step onboarding and a calm 1-scene canvas; power layers reveal organically only when invoked. |
| **Spark Daily Read Ceiling at Multi-User Growth** | While 1–35 daily users fit comfortably inside 50k reads/day, viral growth beyond ~50 heavy daily users would exceed Spark. | Preserved Repository Boundary (`src/core/data/`) + Backup v4 portability guarantee clean optional migration to Blaze (pennies/user/mo) or self-hosted Postgres/SQLite via Hono without rewriting a single plugin. |
