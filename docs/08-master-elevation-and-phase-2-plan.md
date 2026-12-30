# 08 · Master elevation and Phase 2 plan

## Starting point

Firebase Hosting on Spark is the deployment target in docs/02. Keep Hono for local testing and portability. Phase 1 has working auth, onboarding, semantic theme tokens, a registry and device layouts. The router fixes every view to Mine, Bento reads desktop placements, all plugin adapters are previews, backup stops after 5,000 entries and Workbox precaches even lazy JavaScript. The existing rules isolate accounts but do not model consent.

## 2A · Consent and interaction

Keep strict TS, React 19, Vite 6, Router, Query v5, Zustand, Tailwind v4 and Radix. Keep cmdk for keyboard navigation. Use Motion with reduced motion, lazy layout features for shared indicators and a Radix sheet with a swipe handle, focus containment, viewport height and safe insets. Use dnd-kit handles and keyboard sensors, committing only on drop. Keep editorial type, paper surfaces, contextual indigo for shared spaces, labelled touch targets and tabular figures. Cache plugin code on use only.

Use the same typed document repository for Firestore and sandbox. Page collections with stable cursors. Keep identity and active space separate. Subscribe to the signed-in person's memberships and grants, reset scoped state on access loss, and resolve permissions per plugin before mounting its view, search, actions or widget. Mine is private. Circle contributions stay with the circle on exit.

Generate twelve independent Crockford symbols locally. Only the SHA-256 digest addresses an invite. Use a fragment link, local SVG QR, 48-hour default expiry, limited uses, local cooldown and generic failures. Static Hosting has no trusted IP limiter. Rules deny enumeration, require a real requester and bind approval, use consumption and membership in one atomic operation. A viewer cannot write even when a module is misconfigured. Contributions are author-bound. Item restrictions can only narrow module rights. Recheck membership on every grant. Expose only allow-listed numeric aggregates in separate summaries. Verify using [Firebase atomic rule checks](https://firebase.google.com/docs/firestore/security/rules-conditions) and [query constraints](https://firebase.google.com/docs/firestore/security/rules-query) in a demo emulator project.

## 2B · Daily rhythm

Habits owns four modes, schedule evaluation and partial credit. Use local calendar keys plus actor timezone, exclude rest and grace, cap weekly credit, and batch a day log with its monthly rollup. A year reads at most twelve rollups per person. Keep private annotations out of projections. Align shared days by calendar label. Use themed interactive SVG for rings, matrices, heatmaps, bars and lazy multi-series trends with a goal line. A small SVG renderer avoids a second chart runtime and can accept a formatter for future currency series. Test schedule boundaries, DST, aggregation, attribution and read counts.

## 2C · Capture and continuity

Tasks owns parsing, recurrence, board and comments. Notes owns a lazy Markdown editor, structured shortcuts, templates, preview and conflict copies. Store portable text, render safe React nodes, debounce for 1.5 seconds and flush on exit. Keep each edit's base revision until acknowledged. Test concurrent writers and offline drafts.

Each enabled manifest supplies lazy route, widget and capture views. Search reads the current authorized cache. Core links persist targetPlugin, targetId and label inside their source record and resolve backlinks only within that cache. AnalyticsProvider normalizes dated points and KPIs. Reuse the same data in Bento, search and commands. The archive registry includes disabled records, tombstones, links, logs, rollups and circle metadata. Verify checksums before migration, preview changes and default to skipping existing IDs. Preserve historical permissions as metadata only. Restoring a file must never reinstate a revoked grant.

## Remaining delivery gates

- Verify each slice with strict TS, Biome, dependency boundaries, Vitest, emulator and browser journeys. Before review measure bundle and repository operations, check Hosting CSP, test axe in both themes on phone, tablet and desktop, then stop locally before deploy.
- Phase 3 adds Money and Analytics. Keep integer minor units, immutable FX snapshots, lazy daily cache with offline/manual fallback, exact splits, reversal audit, monthly balances and CSV reconciliation. Analytics discovers authorized providers. Gate on cross-currency fixtures, ledger immutability and twelve months within fifteen reads.
- Phase 4 adds offline 73/66-book structure with user-entered text only, linked Goals via metric providers, private Journal, Sunday Digest from cached summaries and time-capsule Notes. Verify blind reveal, offline operation and every adapter round trip.
- Phase 5 stress-tests two, ten and fifty users, offline recovery, export drills, accessibility, installation and real-device latency. Rehearse rollback and remeasure Spark usage before release.
