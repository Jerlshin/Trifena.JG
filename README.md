# Trifena — Modular Personal & Relational Life-OS

> **Phase 2 is ready for local review.** Phase 1 remains live at [trifena-life.web.app](https://trifena-life.web.app). This branch adds consent-based connections, habits, tasks, notes and portable JSON v2 backups. See the [verification report](docs/09-phase-2-verification.md) for reproducible local checks, operating limits and the rollout checklist.

**Trifena** is an installable personal and shared workspace across phone, tablet and laptop. Choose the tools you need, keep personal records private by default and share selected items with approved people. The current deployment target is Firebase Hosting, Auth and Firestore on Spark. Hono remains available for local testing and portability.

---

## Core Principles

1. **All-in-One Without Bloat:** Every domain module is an opt-in, lazy-loaded plugin. Disabling a module hides its navigation, widgets, listeners, and analytics cleanly without deleting historical data.
2. **Private by Default, Connected by Consent:** Zero public feeds or directory discovery. Connections require high-entropy expiring invite codes/QR + explicit two-step approval, with granular per-module and per-item RBAC (`private` → `summary_only` → `view_only` → `comment` → `contribute` → `full_edit`).
3. **Cost and portability.** Bounded queries, monthly rollups and debounced saves reduce Firestore operations. Repository interfaces and same-account JSON exports keep data portable. Review [the measured costs](docs/09-phase-2-verification.md#firestore-budget) before increasing the number of users.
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
| [08 — Master elevation plan](docs/08-master-elevation-and-phase-2-plan.md) | Phase 1 audit, implementation sequence and remaining roadmap |
| [09 — Phase 2 verification](docs/09-phase-2-verification.md) | Test results, bundle sizes, quota measurements, restore behavior and release checklist |

---

## Agent & Contributor Conventions

See [AGENTS.md](AGENTS.md) for strict architectural boundaries, financial integer-math rules, Firestore quota guardrails, security testing mandates, and Cloud Run Starter Tier deployment rules.
