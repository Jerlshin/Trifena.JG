# 00 — Project Brief & Core Principles

> **Status:** Phase 0 — Discovery & Architecture Blueprint (Awaiting Approval)  
> **Project Name:** Trifena  
> **Repository:** `git@github.com:Jerlshin/Trifena.JG.git`  
> **Target Platform:** Cross-device installable Progressive Web App (Laptop, Tablet, Mobile)  
> **Target Hosting:** Google Cloud Starter Tier via Antigravity Apps ($0 ongoing extra infrastructure cost)

---

## 1. Executive Vision

**Trifena** is a calm, modular, plug-and-play **Personal & Relational Life-OS**. It exists to solve a recurring modern software failure: people currently split their daily life across 6–10 disconnected, subscription-gated, ad-ridden, or bloated apps (one for habits, one for tasks, one for notes, one for multi-currency money & splits, one for scripture/reflection, one for couple coordination)—yet every existing "all-in-one" alternative punishes them with steep setup taxes, sluggish cloud lag, broken mobile UX, or forced features they never asked for.

Trifena takes the opposite stance:

1. **You assemble your own OS.** The core shell is intentionally lean and quiet. Every domain capability—Habits, Tasks, Notes, Multi-Currency Money, Bible Verses & Study, Unified Analytics, Goals, Mood/Journal—is an **opt-in plugin** that can be enabled, disabled, reordered, resized, and configured independently.
2. **Private by default, connected by explicit consent.** Trifena is a private personal sanctuary first—never a public social feed. Sharing starts at zero visibility and happens strictly through cryptographic invite codes/links plus two-step mutual approval, with granular per-module and per-item permissions. Designed first for **two people** (partners), built on primitives that scale seamlessly to **any small circle** (friends, family, accountability groups).
3. **Zero ongoing hosting cost & built for decades.** Architected to run indefinitely at **$0 extra monthly infrastructure cost** on the Google AI Pro + Google Cloud Starter Tier stack, using zero-key public FX data and user-owned content, strict free-tier quota budgets, repository-abstracted persistence, and full-fidelity portable backup/restore so user life data is never held hostage by a vendor, paywall, or policy change.
4. **Craft across every screen.** Native-feeling mobile PWA ergonomics (thumb-zone navigation, 2-tap quick capture, offline resilience), spacious tablet split-views, and Linear/Raycast-grade desktop speed (customizable Bento canvas, `Cmd+K` command palette, keyboard-first workflows).

---

## 2. Non-Negotiable Product Principles

| # | Principle | Concrete Engineering & UX Enforcement |
|---|---|---|
| **P1** | **Opt-In Modularity Without Bloat** | Disabled plugins render **zero** navigation items, **zero** dashboard widgets, **zero** analytics cards, and attach **zero** database listeners—while preserving historical records intact if re-enabled later. |
| **P2** | **Privacy-First Consent** | Deny-by-default database rules. No public profiles, no user directory search, no accidental sharing. Every shared scope (from `summary_only` to `full_edit`) is explicitly granted per circle and revocable in one tap. |
| **P3** | **Zero-Cost Longevity** | $0 extra/month infrastructure budget. No paid SaaS APIs, no credit-card-gated third-party services, no expiring 30/90-day trial databases, no auto-pausing primary DBs. |
| **P4** | **Zero Data Loss & True Portability** | Every document carries `schemaVersion`. Destructive deletes default to soft-delete tombstones (`deletedAt`). Money uses an immutable integer minor-unit ledger. Full JSON + CSV export and verified round-trip import ship in Phase 1, not as an afterthought. |
| **P5** | **Shame-Free, Calm Ergonomics** | No manipulative red badges, no punitive zero-tolerance streak wipes, no ad banners, no upsell modals, no forced AI pop-ups. Software adapts to real human rhythms (sick days, travel, rest days). |
| **P6** | **Speed Is a Feature** | Optimistic local writes, IndexedDB offline cache, zero-waterfall client navigation, sub-100ms interaction latency, and strict mobile bundle budgets. |

---

## 3. Core User Personas

### Persona A — Solo Power User ("The Intentional Builder")
- **Profile:** Works across MacBook (desktop), iPad/tablet, and phone; tracks daily habits, technical/personal notes, multi-currency spending (e.g., EUR + INR + USD), reading/scripture reflections, and quarterly goals.
- **Frustrations:** Notion feels slow and bloated on mobile; Obsidian becomes a weekend plugin-maintenance rabbit hole; Splitwise paywalled basic daily entries; YouVersion feels like a noisy social feed.
- **What Success Looks Like:** Opens phone in line at a café → logs a €4.50 coffee in **< 6 seconds** offline. Opens laptop on Sunday night → reviews weekly habit consistency, net cashflow across currencies, and linked journal reflections on one clean Bento canvas with `Cmd+K`.

### Persona B — Connected Pair / Couple ("Two Lives, Selective Shared Space")
- **Profile:** Two partners (Trifena's launch cohort) who each maintain their own personal private space while collaborating closely on shared life pillars.
- **Sharing Pattern:**
  - *Shared Budgets & Split Expenses:* `full_edit` on a shared household wallet and trip split ledger; personal bank wallets remain strictly `private`.
  - *Habits & Routines:* `summary_only` or `view_only` ("encouragement without micromanagement" — see partner's daily pulse or completion ring without reading private reflections).
  - *Shared Tasks & Goals:* `contribute` / `full_edit` on joint errands, travel checklists, and savings milestones.
  - *Bible Verses & Notes:* `view_only` or `comment` on curated highlights and shared study collections; personal journal remains 100% `private`.
- **What Success Looks Like:** Switching between **"Mine"**, **"Partner's Shared View"**, and **"Our Shared Space"** takes one tap, with unmistakable visual scoping so neither partner ever wonders *"Wait, is this private or visible to them?"*

### Persona C — Small Intentional Circle ("Friends, Family, or Accountability Group")
- **Profile:** 3–10 trusted people (e.g., a trip group splitting multi-currency expenses, a 4-person scripture study group, or a fitness accountability pod).
- **Sharing Pattern:** Invited via an expiring multi-use or single-use invite code with explicit admin approval. A travel group only sees the **Trip Shared Wallet + Shared Itinerary Notes**—zero access to anyone's personal habits, journals, or private finances.
- **What Success Looks Like:** The exact same `circles` + `memberships` + per-module RBAC architecture handles a 2-person couple and an 8-person circle with zero special-case hacks.

---

## 4. Explicit Non-Goals for v1 (Scope Protection)

To avoid building a bloated monolith that never ships, Trifena v1 **explicitly excludes**:

1. **Public Social Graph / Discovery Feeds:** No public profiles, follower counts, global leaderboards, or algorithmic feeds.
2. **Automated Open-Banking / Plaid Aggregators:** Paid, regionally fragmented, fragile, and violates the $0-cost + privacy mandate. Multi-currency finance starts with ultra-fast manual entry, recurring templates, and CSV/JSON import.
3. **Built-In Copyrighted Bible Text Hosting:** Trifena never bundles, scrapes, or redistributes third-party Bible translation texts (such as RSV-2CE, NIV, ESV, or NLT). Instead, the Scripture plugin provides a granular **73-book canonical Book → Chapter → Verse picker**, translation label tags, reading-plan tracking, and user-entered verse + reflection cards so users can study from *any* translation or language they own.
4. **Heavy Rich Media / Video / File-Drive Hosting:** No multi-gigabyte photo galleries or video uploads (protects the 1 GiB Firestore / zero-cost storage envelope). Text, structured metadata, lightweight SVG/icons, and external links only in v1.
5. **Real-Time Collaborative Multiplayer Cursor Editing (CRDT Google-Docs style):** Overkill for v1 notes and expensive on Firestore writes. Shared notes use clean optimistic save + revision conflict detection/merge cards.
6. **Third-Party Untrusted Code Marketplace:** All v1 plugins are first-party, statically typed, manifest-registered modules bundled cleanly with code splitting (lazy-loaded chunks)—no arbitrary third-party JS injection security surface.
7. **Always-On Push Notification Spam Engine:** No nagging notification loops; gentle in-app digests, optional browser/PWA reminders where supported, and user-controlled quiet hours.

---

## 5. Measurable UX & Engineering Quality Bars

Every Phase 1–5 milestone is verified against concrete quantitative targets:

| Quality Dimension | Target Metric | Verification Method |
|---|---|---|
| **Cold Start (Warm PWA / Cached Shell)** | **< 400 ms** to interactive (TTI) on mid-range mobile | Lighthouse Mobile + Chrome DevTools throttling |
| **Cold Start (Cloud Run Scale-from-Zero)** | **< 1.5 s** first HTML byte (cold container) / **< 150 ms** warm | Cloud Run trace & `curl -w` timing |
| **Tap-to-Capture Latency (Mobile)** | **≤ 2 taps / < 6 seconds** to log an expense, habit check, task, or quick note | Playwright mobile viewport timing + manual ergonomic audit |
| **Interaction Response (Optimistic UI)** | **< 50 ms** visual state update on habit toggle / task check / tab switch | React Profiler + local Firestore cache |
| **Offline Resilience** | **100% read + write** continuity for enabled plugins when airplane mode is toggled; automatic reconciliation on reconnect with visible sync badge | Playwright offline emulation test suite |
| **Initial JS Bundle (Core Shell)** | **< 180 KB gzipped** initial load; disabled plugins **0 KB** loaded until enabled (dynamic `import()`) | Vite rollup visualizer / bundle budget CI check |
| **Accessibility** | **WCAG 2.1 AA** contrast (≥ 4.5:1 body text), 100% keyboard navigability, ≥ 44×44 px touch targets on mobile/tablet, full `prefers-reduced-motion` compliance | axe-core automated Playwright checks + keyboard walkthrough |
| **PWA Craft** | Installable on iOS Safari, Android Chrome, and Desktop Chrome/Edge; proper safe-area insets; standalone display mode | Lighthouse PWA audit + real-device install check |
| **Free-Tier Quota Discipline** | **< 1,500 Firestore reads/day** and **< 400 writes/day** for an active 2-person couple (< 3% of Spark daily cap) | Firestore Emulator read/write counter instrumentation |
| **Backup Round-Trip Fidelity** | **100% lossless** JSON export → wipe test workspace → import verification across all enabled plugins | Automated Vitest + Emulator round-trip test |

---

## 6. Document Map

- Next: [01 — Competitor Research & Differentiation](01-competitor-research.md)
- Infrastructure & Data Safety: [02 — Hosting Longevity & Data Safety](02-hosting-longevity-and-data-safety.md)
- Modularity: [03 — Plugin Architecture & Feature Catalog](03-plugin-architecture-and-feature-catalog.md)
- Privacy & RBAC: [04 — Identity, Connections & Security Model](04-identity-connections-and-security-model.md)
- Experience & Craft: [05 — UI/UX & Design System](05-ui-ux-and-design-system.md)
- Engineering Decisions: [06 — Tech Stack & ADRs](06-tech-stack-and-adr.md)
- Delivery Plan: [07 — Roadmap & Milestones](07-roadmap-and-milestones.md)
