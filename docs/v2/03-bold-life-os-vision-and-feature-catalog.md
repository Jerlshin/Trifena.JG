# 03 — Bold Life-OS Vision & Complete Feature Catalog

> **Vision Statement:** Turn Trifena from an impressive 8-module personal tool into a **hyper-customizable, deeply unified Life Instrument** — where *anything* in solo or shared life can live calmly, effortlessly, and coherently, without a single gram of bloat for someone who only wants 2 modules.

---

## 1. Tier 1 — Deep Elevation of the Existing 8 Modules (From "Solid v1" to "Category-Best")

Before expanding horizontally, every existing v1 module evolves from "cleanly working MVP" to something people would gladly use even if it were a standalone app:

### 1.1 Habits & Routines v2 — *Adaptive Rituals & Energy-Aware Momentum*
- **Time-of-Day Anchored Rhythm:** Daily view automatically groups habits into collapsible **Morning / Afternoon / Evening / Anytime** chapters with drag-to-reorder inside each anchor and quick anchor completion progress rings.
- **Interactive Routine Step-Runner:** Tapping a `Routine` habit expands its steps inline (with optional calm countdown timer per step, e.g., *"Stretch — 5 min"*), rather than checking all steps blindly at once.
- **Minimum Viable Habit (MVH) Scaling:** Every habit optionally defines a *Low-Energy Floor* (e.g., Target: *"Read 20 pages"* → Low-Energy Floor: *"Read 2 pages"*). When the user logs Low Energy in Journal or toggles **Low-Battery Mode**, Trifena automatically softens targets so momentum survives hard days without guilt.
- **1-Tap Micro-Interactions:** Swipe or single-tap inline `+1 / -1` for both `Target` and `Limit` habits, 1-tap `Grace Day` action directly on the row, and **Vacation / Recovery Pause Window** (pause all or selected habits for a date range with zero consistency penalty).
- **Habit Stacking Chains & Momentum Narrative:** Visual cue chaining (`Morning Coffee → Prayer → 10m Stretch`) + human momentum insights (*"Steadiest month since April · 14 active days + 2 intentional rest days"*).
- **Together Rituals (Circles):** Pack circle summaries into one monthly rollup doc (fixing v1's 14-query storm), add non-punitive **"Together Milestones"** (*"10 Together Days this month"*), and gentle one-tap appreciation notes alongside `Cheer ♡`.

### 1.2 Tasks & Focus v2 — *Calm Velocity & Deep-Work Flow*
- **Rich Natural-Language Omnibox Parser:** Understands weekdays (`fri`, `next mon`), relative offsets (`in 3d`), recurrence (`every mon`, `every 1st`, `every 2 weeks`), priority (`!high`), `#tags`, `@assignee`, Life Area (`~health`), and `[[links]]` — with **live parsed preview chips** directly beneath the input before submitting.
- **Full Task Context & Horizon Views:** Adds a Markdown `notes` body field, time estimate chips (`5m`, `15m`, `30m`, `1h+`), and four clean horizons: **Today** (default landing tab — includes overdue!), **This Week / Upcoming**, **Inbox**, and **Someday / Waiting**, plus **Board** and a clean searchable **Logbook** of completed work.
- **Gentle Overdue Triage:** Overdue tasks never turn screaming red; instead a calm banner offers 1-tap triage (*"3 tasks carried over from yesterday — [Move to Today] [Push to Tomorrow] [Review]"*).
- **Built-In Calm Focus Timer:** Launch a serene 25m / 50m / open-ended focus timer directly from any task; on completion, optionally log a linked Habit check-in or append focus minutes to the unified timeline.
- **Tag, Area, Priority & Assignee Filters:** Instant pill filters + saved filter views (e.g., *"Quick <15m wins"*, *"Assigned to me in Our Home"*).

### 1.3 Notes & Second Brain v2 — *Editorial Hybrid Writing & Living Knowledge*
- **Live Hybrid Markdown Editor:** Replaces the clunky `Write / Read` tab toggle with a single calm live-styled editing surface (headings, *italics*, **bold**, `inline code`, fenced code blocks, callouts, dividers, clickable checklists, numbered lists, and clickable `[[wikilinks]]` rendered smoothly while typing — inspired by *Bear* and *Craft*).
- **Cursor-Anchored `/` and `[[` Popovers:** Floating keyboard-navigable menus anchored at the caret (and docked cleanly above the keyboard on mobile) with **fuzzy case-insensitive search** across *all* enabled modules and **"Create note on the fly"** if a `[[target]]` doesn't exist yet.
- **Local Backlink Mini-Graph & Context Snippets:** Every note shows both outgoing links and incoming backlinks *with the surrounding sentence snippet* and module badge — plus an opt-in lightweight SVG local neighborhood graph (`1–2 hops`, pure client SVG, zero heavy graph library).
- **Smart User Templates & Variables:** Users create reusable templates supporting `{{date}}`, `{{week}}`, `{{space}}`, and `{{day_of_week}}` (e.g., *Book Notes*, *1:1 Meeting*, *Sunday Planning*, *Trip Brief*).
- **Ceremonial Time Capsules:** Promote Time Capsules out of the hidden `<details>` footer into a clean toolbar action (`Seal until…`). When an unlock date arrives, a serene **"A letter from your past self is ready to open"** card rises onto the Dashboard and Unified Timeline, with a tactile unsealing transition.
- **Live Editable Dashboard Scratchpad:** Edit your pinned Scratchpad directly on the Bento Canvas with 1.5s debounced auto-save — no full-page navigation required for quick jots.

### 1.4 Money & Splits v2 — *Personal Wealth Clarity + Effortless Shared Life*
- **Net Worth & Balance-Sheet Timeline:** Adds optional **Asset** (Investments, Property, Retirement) and **Liability** (Mortgage, Loan, Credit Balance) wallet classes alongside `Bank / Cash / Card / Savings`, plus lightweight monthly net-worth snapshots (`YYYY-MM` rollup) powering a clean multi-year Net Worth curve across currencies.
- **90-Day Cashflow Runway & Bill Calendar:** Projects wallet balance forward by subtracting scheduled `Bills` and adding scheduled **Recurring Income** (new!), instantly answering *"How much is genuinely safe to spend before payday?"*
- **Trip & Event Spending Envelopes (`#tags` + `memo`):** Add optional `tags[]`, `note` (memo), and `links[]` to transactions. Tagging expenses with `#lisbon-2026` (or linking a Travel trip) automatically aggregates total multi-currency trip spend, daily burn rate, and per-person split balance in one envelope view!
- **Subscription Auditor & Annual Cost Lens:** Groups recurring bills/subscriptions into a single view showing monthly & annualized cost in home currency, next renewal countdown, and unused/price-creep detection when a new bill entry exceeds prior average by >10%.
- **3-Second Mobile Expense Compose:** Recent merchant autocomplete (learns locally from your last 90 days: typing `"Aldi"` pre-fills `Groceries` + `Everyday Card`), inline math keypad, **Favorite Templates** (*"Morning Coffee €4.20"*), and **Saved Circle Split Presets** (*"Us 50/50"*, *"Income Ratio 60/40"*).
- **Hardened 32-Currency FX & O(1) Splits Rollup:** Full reference-band FX protection for all 32 currencies (`docs/v2/01` §4.1) + incremental `ledgerSplitSummary/current` rollup so opening Splits always costs **1 read**, even after 5 years of shared history.

### 1.5 Scripture & Reflections v2 — *Living Study, Prayer & Memory*
*(Strictly preserving zero copyrighted Bible text — user brings their own words/translation.)*
- **Thematic Study Chains:** Link passages in an ordered narrative sequence (e.g., *"Peace in Anxiety"*: `Phil 4:6–7 → Isa 26:3 → Ps 23:1–4 → John 14:27`) with connecting commentary notes, viewable as a calm vertical reading scroll.
- **Spaced-Repetition Verse Memory Studio (100% Client-Side):** Opt-in lightweight FSRS/Leitner review queue for verses the user wants to memorize — progressive cloze blanks, first-letter hint mode (`"T_ L___ i_ m_ s_______"`), and self-rated recall scheduling stored right on the verse record.
- **Prayer & Intercession Ledger:** Dedicated sub-tab (togglable!) for personal or circle prayer intentions (*Active*, *Answered*, *Gratitude Archive*), optionally linked to a Scripture passage or a Person in `People`. Looking back at *Answered Prayers* on Sunday or Year-End is deeply moving.
- **Synchronized Circle Reading Plans:** In shared circles, each member has their own quiet checkmark on a shared reading plan (*"Both read Mark 5"*) plus an optional chapter reflection thread that unlocks once you mark the chapter read (blind-reveal optional, preventing spoilers!).
- **Optional Liturgical / Seasonal Rhythm Overlay:** Opt-in lightweight calendar indicator (Advent, Christmas, Lent, Easter, Ordinary Time, or user-defined spiritual seasons) gently tinting reading themes without imposing dogma.

### 1.6 Goals & Milestones v2 — *Composite Horizons & Living Proof*
- **Composite Multi-Source Goals:** A single goal can track **multiple live metrics + milestones + linked items** simultaneously (e.g., *"Lisbon Move 2027"* combines Money Savings Wallet `€12,000`, Tasks `#lisbon` `18/24`, and Habits `Portuguese 80%`).
- **Horizon Board & Pace Curve:** Organize goals by **Now (This Quarter)**, **This Year**, and **Someday / Life Chapters**, with a gentle historical progress curve rather than just a single static progress bar.
- **Full Link Graph & Milestone Attribution:** Wire `<Related />` into every Goal card (link Notes, Journal reflections, Scripture verses, and Decisions), add optional milestone due dates, and show who completed a milestone in shared circles.
- **Celebration & Retrospective Prompt:** Reaching 100% offers a warm 1-tap **"Capture Milestone Memory"** flow that writes a formatted keepsake into Journal/Notes and projects a highlight onto the Life Timeline.

### 1.7 Mood & Journal v2 — *Emotional Granularity & Shared Keepsakes*
- **Two-Tier Emotion Compass (*How We Feel*-Inspired):** Keep the 10-second 5-point Weather Mood + Energy tap on the surface, plus an optional 2nd tap into a calm 4-quadrant feeling picker (High/Low Energy × Pleasant/Unpleasant) and custom user feeling tags.
- **Clickable Year-in-Pixels & Multi-Year "On This Day":** Every pixel in the annual grid opens a quick preview popover with that day's one-liner and a jump button; `Before` expands into a multi-year memory river (`1 month`, `6 months`, `1 year`, `2 years`, `3 years ago`).
- **Cross-Module `[[Links]]` & Custom Weekly Prompts:** Link any Journal day to Verses, Goals, People, Trips, or Notes; customize your 3 Sunday reflection prompts or rotate from curated prompt decks (*Gratitude*, *Stoic*, *Faith*, *Career*, *Relationships*).
- **Rich Circle Question Rituals:** Add post-reveal reply threads, bookmarking favorite couple answers, custom question queues (schedule questions for anniversaries or road trips), and 1-click **"Export Our Questions Book"** (clean printable HTML/Markdown).

### 1.8 Insights v2 — *Visual Storytelling & Seasonal Intelligence*
- **Visual Proof Overlays for Every Correlation:** Tapping any statistically verified correlation opens an interactive dual-series overlay chart highlighting the exact days that drove the pattern, with plain-English storytelling (*"On the 16 days you slept ≥ 7.5h, your afternoon focus averaged 4.3 vs. 2.9"*) and optional collapsible stats details (`r`, 95% CI, effective $N$).
- **Multi-Metric Comparison Explorer:** Pick any 2 enabled time series (including from new modules or custom Micro-Modules!) and compare them on one synchronized chart across 30D / 90D / YTD.
- **Life-Area Balance Radar:** Aggregates activity and consistency across the user's configured **Life Areas** (*Health*, *Faith*, *Finances*, *Us*, *Home*, *Growth*) into a calm geometric balance compass.
- **Seasonal & Annual "Year in Review" Magazine:** Client-generated Quarterly and Annual editorial wrap-ups (*Your Season in Numbers, Milestones, Favorite Verses, Brightest Weeks, Top Trips, and Net Cashflow*) — 1-tap archive to Notes or export to print/PDF.

---

## 2. Tier 2 — Complete Opt-In Life-OS Module Universe (8 Plug-and-Play Modules)

Every module below is **100% opt-in**, lazy-loaded (`0 KB` / `0 reads` / `0 UI` when OFF), follows the exact `TrifenaPluginManifest` contract, never imports another plugin, and works cleanly in both Solo and Circle spaces.

| Module ID | Display Name | Core Job & Craft Inspiration | Key Entities & Storage Packing | Killer Cross-Module Synergies (via Core Fabric) |
|---|---|---|---|---|
| **`rhythm`** | **Time, Rhythm & Countdowns** | Calm agenda, lightweight time-blocks, and emotional **Milestone Countdowns** (anniversaries, exams, trips, birthdays, deadlines). Inspired by *Structured* + *Notion Calendar*. | Events & Countdowns (`modules/rhythm/items`) + optional read-only `.ics` import/export. | Projects dated events from *Tasks*, *Bills*, *Travel*, *People* birthdays, and *Time Capsules* onto one calm calendar via `timelineProvider` — zero direct imports! |
| **`body`** | **Body, Fitness & Care** | Workouts (sets/reps/duration/distance), sleep hours/quality, hydration, medications/supplements, skincare, cycle/symptom logs. Inspired by *Gentler Streak* + *Bearable* + *MacroFactor*. | Routines/Plans (`modules/body/items`) + dense daily logs packed into `bodyRollups/{YYYY-MM}` (1 read/month!). | Emits normalized `sleep`, `movement`, `symptom`, and `recovery` series straight into **Insights** correlations (e.g., *"Sleep vs. Mood"*, *"Workouts vs. Energy"*) and **Goals** (`goalMetricProvider`). |
| **`people`** | **People & Relationships** | Personal relationship memory — family, close friends, mentors. Tracks birthdays, warmth/keep-in-touch cadence (*Tody*-style decay bar, zero red guilt!), gift ideas vault, favorite coffee/sizes, and conversation notes. Inspired by *Monica* + *Clay*. | Person profiles (`modules/people/items`) + interaction logs packed in `peopleRollups/{YYYY}`. | Birthdays project onto **Rhythm**; gift ideas link to **Money** transactions & **Hearth** wishlists; interactions link via `[[Person]]` from **Journal**, **Notes**, and **Scripture** prayer lists. |
| **`travel`** | **Travel, Trips & Packing** | End-to-end trip hubs with **3 smart phases** (*Planning → Active Trip → Memory Archive*): day-by-day itinerary, flight/hotel booking metadata (text-only, zero PDF bloat), reusable weather-smart packing checklists, and local currency reference. Inspired by *Flighty* + *Wanderlog* + *PackPoint*. | Trips, Itinerary legs, Packing lists (`modules/travel/items`). | Active Trip triggers **Travel Mode Scene** (local automation!); automatically binds to a **Money** `#trip` multi-currency budget & split ledger; post-trip compiles a **Story Mode** travel chapter! |
| **`home`** | **Home, Care & Warranties** | Two serene halves: (1) *Tody*-style **need-based chore & home maintenance freshness bars** (AC filter, car service, plants, sheets — no calendar shame, fair circle rotation); (2) *Homebox*-style **asset, warranty & document metadata vault** (serial #, purchase date, warranty expiry countdown, physical location, printable QR bin labels). | Chores/Maintenance & Assets (`modules/home/items`) + maintenance logs in `homeRollups/{YYYY}`. | Warranty expiries & service due windows project to **Rhythm**; asset purchase price links to **Money**; chore fairness works seamlessly in **Circles** (couples/housemates). |
| **`library`** | **Books, Media & Learning** | Triage-first queue (*Want / In Progress / Finished / Shelved*) for books, articles, podcasts, films, and courses — with *StoryGraph*-style mood/pace tags, progress tracking (pages/chapters), personal quote captures, and concise takeaways. Inspired by *Readwise Reader* + *StoryGraph* + *Letterboxd*. | Media items & Lists (`modules/library/items`). | Quotes & takeaways link bidirectionally to **Notes** & **Journal**; reading pace feeds **Goals** (*"Read 24 books"*) and **Insights**; Circles unlock shared **"Our Watchlist / Book Club"**! |
| **`decisions`** | **Decisions & Life Ledger** | High-stakes personal & couple decision journal (career move, apartment, major purchase, relationship choice): captures context, alternatives, expected upside/downside, emotional state, and a **future review date** (6m/1y later) that resurfaces for calm hindsight calibration; plus a **Personal Principles** page. | Decisions & Principles (`modules/decisions/items`). | Review dates resurface on **Dashboard / Rhythm** like Time Capsules; links to supporting **Notes**, **Money** budget impact, and **Journal** reflections; supports **Circle Co-Decisions** (both partners record perspectives before committing!). |
| **`hearth`** | **Shared Living, Meals & Wishlists** | Practical everyday household harmony: instant-tap **Shared Groceries & Errands** lists (grouped by aisle), **Weekly Meal Plan + Personal Recipe Box** (tap a meal to add missing ingredients to groceries!), and **Wishlists / Gift Registries** (with server-enforced *"Secretly Claimed"* flag in circles so you don't ruin birthday surprises!). | Lists, Recipes, Meal weeks, Wishlists (`modules/hearth/items`). | Groceries sync live across partners on mobile; meal plans link to **Money** grocery budget; wishlists connect directly to **People** gift ideas and **Goals**. |

---

## 3. Tier 3 — Ten "Delusional-Good" Moonshot Differentiators

These are the **10 category-defining innovations** that move Trifena beyond "great modular app" into *"wait — how does something this thoughtful, cohesive, and free actually exist?"* territory. Every single one is engineered in `docs/v2/04` and `docs/v2/05` to work cleanly on Spark / local-first architecture.

### Moonshot 1 — **Trifena Forge (No-Code Micro-Module Studio)**
*What if Trifena could track literally ANYTHING in your unique life — Espresso Dial-In Logs, Plant Watering, Piano Practice Pieces, Car Fuel Economy, Freelance Client Hours, Dog Meds, or Side-Project Revenue — without waiting for a developer to build a plugin?*
- Users open **Forge** inside Plugin Manager and compose a **Custom Micro-Module** in under 90 seconds using visual building blocks (or pick a community JSON template):
  - **Fields:** Checkbox, Number + Unit, Currency (`minorUnits`), Rating (1–5), Single/Multi Select, Date, Short Text, Long Markdown, or Entity Link.
  - **Behavior:** Cadence (daily log vs. catalog/collection), Bento Widget style (Counter, Ring, Quick-Log list, Sparkline, Latest Entry), Chart type (Columns, Trend, Heatmap), and Sharing Scope (`private`, `summary_only`, or Circle).
- **The Architectural Magic:** Forge stores only a tiny declarative JSON schema (`MicroModuleDefinition`) and runs every user-created micro-module through a **single ~15 KB lazy-loaded generic runtime** that implements the exact `TrifenaPluginManifest` contract. That means your custom *"Coffee Bean Tracker"* or *"Migraine Log"* **automatically** gets: Bento widgets, `Cmd+K` search, Omnibox capture, `[[backlinks]]`, `Insights` Spearman correlations (*"Does late espresso correlate with sleep?"*), `Goals` auto-tracking, encrypted JSON/CSV backups, Trash, and Circle RBAC!

### Moonshot 2 — **"The River" (Unified Living Life Timeline & Story Mode)**
*We live life as one continuous story, not 12 separate database tables.*
- **The River** is a first-class core surface (reachable from Dashboard or sidebar) where every enabled module projects its dated moments via `timelineProvider` into one serene, scrollable chronological stream.
- Scrub smoothly across **Today → Any Week → Any Month → Any Year**:
  > **Saturday, Oct 14 · Lisbon**  
  > `Mood: Bright (5/5) · Energy: Full` — *"Walked up to Alfama before sunrise."*  
  > `Money` · €42.00 Time Out Market *(Split 50/50 · Our Home)*  
  > `Habits` · 5/5 kept + 2 Together Days  
  > `Scripture` · Kept Psalm 121:1–2  
  > `Library` · Finished *The Creative Act* (★★★★☆, Reflective)  
  > `Notes` · Created *"Notes from Belém café"*
- **Story Mode (Life Chapters):** Group any date range, tag (`#lisbon-2026`), or Life Area into a curated **Life Chapter** rendered in gorgeous *Newsreader* editorial typography — turning raw daily tracking into an heirloom memory journal you actually want to revisit ten years from now.

### Moonshot 3 — **Living Context Modes ("Scenes")**
*Borrowing Flighty's smart-state genius and Apple Focus Modes — bringing them cross-platform inside your Life-OS.*
- Instead of one crowded permanent dashboard, users can craft or switch between **Living Scenes** with 1 tap (or keyboard `1–5` / gentle time-of-day suggestion / local trigger):
  - **Morning Sanctuary (6–9 AM):** Daily Verse + Morning Habits + 10s Intention + Today's Top 3 Tasks. Money & Work vanish.
  - **Deep Work:** Active Focus Timer + Top 3 Tasks + Pinned Scratchpad + compact density.
  - **Travel Mode (auto-suggested during an active `travel` Trip!):** Active Trip Itinerary + Packing checklist + Multi-currency Quick Converter + Trip Split Wallet.
  - **Evening Wind-Down:** Evening Habits + 10s Mood/Gratitude Check-In + Reading Queue + warm dimmed accent.
  - **Sunday Review:** Weekly Digest + Weekly Journal Reflection + Upcoming Bills + Next Week's Horizon.
  - **Couple Night (Circle Scene):** Blind-Reveal Question + Appreciation Jar + Shared Goals + Date/Watchlist.
- Switching scenes swaps your Bento layout, adapts quick-capture defaults, adjusts visual density, and optionally shifts accent tone — **killing attention residue permanently.**

### Moonshot 4 — **Local Privacy-First Life Automations ("Rhythms & Triggers")**
*Personal IFTTT that runs 100% locally in your browser with zero cloud servers, zero data leaving your device, and zero webhook fragility.*
- Users enable or create readable, declarative cross-module automations powered by the Core Event Bus:
  - *"When my **Morning Routine** reaches 100% → softly invite a **10s Journal Check-In**."*
  - *"When a **Travel Trip** enters Active phase → suggest switching to **Travel Mode Scene** and create a **#trip Money Envelope**."*
  - *"When a **Shared Goal** reaches 100% → pre-draft a **Memory Capsule** note in our circle."*
  - *"When I mark a **Book** Finished in Library → prompt a 3-line takeaway Note linked to `[[Book Title]]`."*
  - *"When **Energy ≤ 2** in Journal → offer 1-tap **Low-Battery Mode** for Habits & Tasks."*
  - *"When a **Warranty** in Home is 30 days from expiry → create a reminder Task in Inbox."*
- Loop-guarded, idempotent, inspectable in a plain-English execution log, and 100% toggleable.

### Moonshot 5 — **Energy-Adaptive Day Scaling ("Low-Battery Mode")**
*Software that actually notices when you are human.*
- Triggered either manually from the top bar (`Battery Low`) or gently suggested when you log Mood/Energy `≤ 2` in Journal:
  1. Habits temporarily fold to their **Minimum Viable Version** (e.g., *"Run 5 km"* → *"Walk 10 min"* or automatic Grace Day option).
  2. Non-urgent Tasks gently snooze into Tomorrow with 1 tap, leaving only 1–2 essential commitments visible.
  3. Dashboard strips away comparative KPIs/deltas and switches to calm spacious density.
- Directly solves the #1 reason people abandon life trackers during stressful work weeks or illness.

### Moonshot 6 — **Living Relational Rituals & Shared Keepsakes ("Us")**
*Deep, non-creepy human connection for couples, close friends, and families — zero social feeds, zero surveillance.*
- **The Appreciation Jar (Circles):** Drop quiet 1-line notes of gratitude about your partner or circle member throughout the year (*"Loved how you handled the airport delay calmly"*). Locked by Firestore rules until your chosen **Opening Day** (Anniversary, New Year's Eve, or Birthday) — then unsealed together like a shared digital keepsake!
- **Shared Countdowns & Milestones:** *"42 days until Kyoto"*, *"1,000 days since moving in"*, visible on both dashboards.
- **Blind-Reveal Sync Check-Ins:** Beyond daily questions, run a calm monthly **"State of Us"** 4-prompt check-in where both answers unlock simultaneously — fostering honest, unanchored reflection.
- **Together Chapters:** Automatically weave shared splits, circle photos-free itinerary notes, together habit days, and shared questions from a trip or year into one shared **Circle Story Chapter**.

### Moonshot 7 — **Universal Omnibox ("Speak in Human")**
*Capture anything in life in under 3 seconds from one universal input (`Cmd+K` on desktop, `+` on mobile).*
- Type naturally without choosing a module first:
  - `18.50 ramen #food split us` → **Money** (Expense, €18.50, Eating out, Split 50/50 in *Our Home*)
  - `Renew passport next fri !high` → **Tasks** (Due Fri, High priority)
  - `Rom 8:28` → **Scripture** (Keep Romans 8:28)
  - `mood 4 energy 3 calm walk by river` → **Journal** (Logs today's check-in)
  - `ran 6km 34m` → **Body** (Logs workout)
  - `call mom every 2w` → **People / Rhythm** (Updates keep-in-touch cadence)
  - `read Dune #scifi` → **Library** (Adds to Reading Queue)
- Pure synchronous deterministic matchers score intent in `< 2ms`, display an unmistakable live preview pill, and let you hit `Enter` to save or `Tab` to switch target module. Zero AI latency, works 100% offline!

### Moonshot 8 — **Personal Pattern & Season Intelligence (100% Local Core + Optional BYOK AI Hook)**
- **Always-Free Local Intelligence (Core):** Extends v1's Spearman engine with **Lag-2 discovery**, **Seasonal Year-over-Year comparisons** (*"This Autumn vs. Last Autumn"*), **Weekday Rhythm Fingerprints**, **Life-Area Drift Alerts** (*"Health & Faith stayed steady; Social warmth dipped this month"*), and **Spending-vs-Mood anomaly insights** — 100% private, computed locally in milliseconds.
- **Strictly Optional BYOK (Bring Your Own Key) Private Reflection Adapter (Future Wave):** For power users who *want* conversational AI reflection without ever breaking Trifena's $0 guarantee or privacy trust:
  - User supplies their own API key (Gemini / Claude / OpenAI — stored encrypted locally in browser only, *never* persisted to Firestore!) **or** connects a local Ollama/WebLLM endpoint.
  - Before any request leaves the device, a **Consent Redaction Preview** shows the exact anonymized JSON slice being sent (e.g., *last 30 days mood trend + weekly headlines, financial amounts stripped*), letting the user ask *"What themes kept draining my energy this quarter?"* or *"Draft a gentle review of our Lisbon chapter."*
  - If untouched, **0 KB** of AI UI or code ever loads.

### Moonshot 9 — **Sovereign Life Archive ("2050-Proof Time Machine")**
*True data sovereignty means your grandchildren could read your life archive without needing Trifena to exist.*
- Alongside v1's encrypted JSON restore archive and CSV ledgers, add **1-Click Sovereign Exports**:
  1. **Obsidian/Plain-Markdown Vault (`.zip`):** Every Note, Journal entry, Scripture reflection, Decision, and Book takeaway exported as clean `.md` files with YAML frontmatter and intact `[[wikilinks]]`.
  2. **Printable Editorial Life Book (`.html` → Print/PDF):** A beautifully typeset *Newsreader* quarterly or annual book (Journal highlights, Answered Circle Questions, Reached Goals, Trips, Favorite Verses) styled cleanly with `@media print` CSS — 100% client-generated, zero server rendering!

### Moonshot 10 — **Zero-Hardware Physical-Digital Bridges**
*Bring Trifena gently into physical rooms and routines using standard web capabilities — zero native app store tax.*
- **Printable QR Storage Labels (`Home` module):** Generate clean printable SVG/PDF label sheets for storage bins, file folders, or toolboxes; scanning opens `/p/home/item/<id>` straight to the bin's contents and warranties.
- **NFC Tag Scene Triggers:** Because Scenes and deep links are clean URLs (`/scene/morning`, `/p/hearth/groceries`, `/capture?mode=money`), users can tap a $0.30 NFC sticker on their nightstand (launches *Morning Sanctuary*), fridge (opens *Shared Groceries*), or gym bag (opens *Body Workout Log*)!
- **PWA Web Share Target API:** Install Trifena as a PWA on Android/desktop and share any book URL, article, or quote from Chrome/Safari straight into Trifena's **Library Queue** or **Notes Inbox**.
