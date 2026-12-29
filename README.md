# Trifena — Modular Personal & Relational Life-OS

> **Status:** **Phase 1 Complete (Hardened & Verified)** — Core Shell PWA, *Linen & Ink* design system, Google Sign-In + Firestore adapter, Plugin Registry skeleton, 60s onboarding, plain JSON backup/restore, baseline `firestore.rules`, and Cloud Run Node.js 22/24 Hono runtime are live on `main` and ready for `.cloud.run` smoke deploy before Phase 2.

**Trifena** is a calm, plug-and-play, offline-resilient **Personal & Relational Life-OS** (installable PWA across laptop, tablet, and mobile phone). Users assemble their own app from opt-in modular plugins—Habits, Tasks, Notes, Multi-Currency Money & Splits, Bible Quotes/Verses & Study, Unified Analytics, Goals, and Mood/Journal—starting strictly **private by default**, connecting only via cryptographic invite codes plus two-step mutual approval, and architected to run indefinitely at **$0 extra monthly infrastructure cost** on the Google AI Pro + Google Cloud Starter Tier ecosystem.

---

## Core Principles

1. **All-in-One Without Bloat:** Every domain module is an opt-in, lazy-loaded plugin. Disabling a module hides its navigation, widgets, listeners, and analytics cleanly without deleting historical data.
2. **Private by Default, Connected by Consent:** Zero public feeds or directory discovery. Connections require high-entropy expiring invite codes/QR + explicit two-step approval, with granular per-module and per-item RBAC (`private` → `summary_only` → `view_only` → `comment` → `contribute` → `full_edit`).
3. **Zero Ongoing Hosting Cost & Longevity:** Engineered for Google Cloud Starter Tier (Cloud Run + Firebase Auth + Cloud Firestore, $0 extra/month) with zero-key daily FX caching, user-entered translation-agnostic scripture reflections (zero copyright/API dependency), strict quota budgets, repository-abstracted persistence, and full-fidelity JSON/CSV/encrypted backup & round-trip import.
4. **Craft Across Every Screen:** Warm tactile minimalism (*Linen & Ink*), thumb-zone mobile PWA ergonomics, tablet split-views, and Linear/Raycast-fast desktop Bento + `Cmd+K` workflows.

---

## Architecture & Discovery Documentation (`/docs`)

| Document | Focus |
|---|---|
| [00 — Project Brief & Principles](docs/00-project-brief-and-principles.md) | Vision, non-negotiable principles, core personas (solo, couple, circle), v1 non-goals, and measurable UX/engineering quality bars |
| [01 — Competitor Research & Differentiation](docs/01-competitor-research.md) | Deep matrices across 6 domains (Notion/Anytype/Obsidian, Habitify/Streaks/Finch, Monarch/YNAB/Actual/Splitwise, YouVersion/Glorify/Lectio 365, Paired/Cupla/FamilyWall, Apple Widgets/Raycast/Linear), top 10 abandonment anti-patterns, and 8 Trifena differentiators |
| [02 — Hosting Longevity & Data Safety](docs/02-hosting-longevity-and-data-safety.md) | Google Cloud Starter Tier / Antigravity Apps audit, Firestore vs. SQL Connect decision, account eligibility & portable exit plan, 6-layer Zero-Data-Loss architecture, 2/10/50-user quota math, and zero-cost daily FX pipeline |
| [03 — Plugin Architecture & Feature Catalog](docs/03-plugin-architecture-and-feature-catalog.md) | Formal TypeScript `TrifenaPluginManifest` contract, Core Shell responsibilities, detailed specs for all 8 opt-in plugins, future Phase 3+ plugin pipeline, and soft-state data isolation lifecycle |
| [04 — Identity, Connections & Security Model](docs/04-identity-connections-and-security-model.md) | Firebase Auth isolation, 60-bit invite code two-step consent handshake, unified pair/circle RBAC matrix, Firestore collection hierarchy, draft deny-by-default `firestore.rules`, 9-scenario security verification matrix, and offline conflict policies |
| [05 — UI/UX & Design System](docs/05-ui-ux-and-design-system.md) | Aesthetic directions (*Linen & Ink* vs. *Studio Glass*), semantic Light/Dark/Accent tokens, adaptive Desktop/Tablet/Mobile PWA wireframes, 60-second onboarding, unambiguous shared-space scoping, and WCAG AA edge states |
| [06 — Tech Stack & ADRs](docs/06-tech-stack-and-adr.md) | ADRs covering Vite 6 + React 19 + TanStack Router + Hono Node 22/24, Firestore repository abstraction, TanStack Query + Zustand, Tailwind v4 + Radix UI + Recharts, validation/testing gates, and modular directory layout |
| [07 — Roadmap & Milestones](docs/07-roadmap-and-milestones.md) | Vertical-slice Phases 0–5 with deliverables, exit criteria, security/quota verification checks, and risk mitigations |

---

## Agent & Contributor Conventions

See [AGENTS.md](AGENTS.md) for strict architectural boundaries, financial integer-math rules, Firestore quota guardrails, security testing mandates, and Cloud Run Starter Tier deployment rules.
