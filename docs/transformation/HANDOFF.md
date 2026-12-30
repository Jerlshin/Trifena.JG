# Phase A handoff to Claude Code Opus 5.6 xhigh

> **Closed on 30 December 2026.** Every row in the Phase B ledgers below is delivered, the three forwarding files and `tests/design-debt.json` are gone, and the retirement list is empty. This document stays as the record of what was asked. For the result, the numbers and the open items read [FINAL-VERIFICATION.md](FINAL-VERIFICATION.md). For the rules in force read section 7 of [AGENTS.md](../../AGENTS.md).

Work on `feat/platform-design-transformation` from the Phase A commit. Base before the transformation is `40fa37e`. No merge, push, production deployment, database migration or Firebase rule change was performed in this stage. Start with `git status --short --branch` and `arei-memory brief`. Keep the local environment file out of the index.

Read [the navigation audit](01-ia-audit-and-architecture.md) and [identity decisions](02-visual-identity-and-design-system.md), then exercise the code. The old project docs still govern the domain. The new visual direction and navigation refine docs/05. Recheck docs/00 through docs/07 before changing architecture. This ledger covers the React surfaces at handoff. Files named below are relative to the indicated directory.

## First ten minutes

1. Use the lockfile and a supported Node LTS. Install with `npm ci` if needed. Run `VITE_FORCE_LOCAL_SANDBOX=true npm run dev`. Open the printed origin at `/design`, then open `/` in a fresh browser profile. Ordinary `npm run dev` follows the configured Firebase environment.
2. In Field guide, change theme, accent and density. Try the sheet, completion ring, chart crosshair, table and retry. Use Tab and Escape. The guide is lazy and development-only. It has no live account or repository.
3. On the public cover change time of day. Try the module switches, a check-in, a note and the example consent toggle. Continue locally, set a currency, select modules and review. Test no modules once. A local session may persist, so use a fresh profile for a second first visit.
4. Compare the screenshot directory under `tests/e2e/design.spec.ts-snapshots` with the app. Seed data comes from `tests/life.ts` and `tests/e2e/seed.ts`. The actual test uses the production build served in sandbox mode. Never load sample data into a real account.
5. Start each migration with the existing route, widget, capture, permissions and tests open together. Reuse the appropriate reference composition. Keep state ownership, data effects and domain helpers in place. Commit focused changes and reduce the debt inventory in the same commit.

## What Phase A owns

| Surface and files under src | Contract to preserve |
| --- | --- |
| `main.tsx`, `app/App.tsx`, `app/router.tsx`, `app/Workspace.tsx` | Existing query provider, development fork, auth readiness, first-run branch, scene links, draft adoption, automation events, scoped route guards, loader shapes and boundaries. Preserve auth unsubscribe, route lazy cache, enabled checks and session keys. |
| `core/auth/SignInScreen.tsx`, `core/onboarding/OnboardingFlow.tsx` | Public cover, local preview, provider CTA, errors, three-step setup, per-module selection and back/retry. No plugin imports on the cover. Auth invokes the real adapter in configured mode. Keep the sandbox label explicit. |
| `core/layout/AppShell.tsx`, `core/theme/useTheme.ts` | Rail, folded and tablet variants, phone dock, Explore Trifena sheet, account and sync, low battery, suggestion, toasts, skip link, route focus and keyboard shortcuts. Apply theme, surface, density, reading preferences and browser theme colour together. |
| `core/connections/Spaces.tsx` | Switch space sheet and audience banner. Keep role, grant, active identity, permissions, feed limits, pagination and shared-profile restrictions intact. `Connections.tsx` is separate work. |
| `core/canvas/BentoCanvas.tsx`, `core/scenes/scenes.ts` | Dated panorama, Scenes, Add widget and Widget preferences sheets. Preserve saved layouts per device, All widgets, template filtering, edit state, explicit resize, undo removal, keyboard moves and one write on drop. Leave the pure resolver in core. |
| `core/command/CommandPalette.tsx` | Command dialog, local scoped lookup, scene and navigation groups, search-to-capture handoff and Quick Capture sheet. Keep text during handoff. Check permissions and preview the destination before committing. Keep lazy actions inside their own plugins. |
| `core/ui/Inspector.tsx`, `core/ui/ModuleMenu.tsx`, `core/ui/Sort.tsx` | Right inspector and phone sheet, dynamic Customize module sheet and sortable handle. Inspector is for preview, opening the source is explicit. Module options are per-feature flags in Mine. Sorting requires keyboard and pointer support. |
| `app/Workbench.tsx` | Add one live example for each new primitive, using fictional values. Keep factory data and component imports outside production entry paths. |
| `../index.html`, `../public/art`, `../public/fonts`, `../public/favicon.svg`, `../public/icons` | Original day and night prints, bundled Latin fonts with licences, mark and install icons. Check art crop and legibility at phone, portrait tablet, landscape laptop and wide desktop sizes. |

### Reference modules under src/plugins

| File | Use it to study |
| --- | --- |
| `habits/Habits.tsx` | A heading with space and date, Check in and Graphs, local day strip, daily ratio, active and archived states, new and edit sheets, summary restrictions and discussion. Keep the separate definition-copy path to a circle. |
| `habits/Today.tsx` | Direct binary checks, routine steps, quantity and check-in detail sheet, grace, compact fortnight pulse, widget, capture, commands and scrollable matrix. Keep the current local day, offline feedback and Undo. |
| `habits/Graphs.tsx` | Lazy report, rolling curve and keyboard readout, month and year Heat, weekday and time comparisons, Together Days, resting, unavailable and loading states. Keep rollups and the distinct group calculation. |
| `money/Money.tsx` | Overview, month and flow views, Activity with filters and paged Ledger, detail, correction and reversal paths, Wallets and New wallet, Budgets, Bills and New bill, payment and circle Splits. Keep scope-dependent first tab, older-split request and sub-feature flags. |
| `money/Compose.tsx` | First wallet, amount input, expense, income, transfer, currency, rate and allocation controls, category suggestions, defaults, validation, Capture and reusable ComposeSheet. Keep all parsing, snapshot, allocation and posting functions in their existing modules. |
| `money/Widgets.tsx` | Cashflow and Plans, compact balances, budget pace and paying bills from a small area. Reuse the domain rows. |
| `notes/Notes.tsx` | Index, folder and template controls, phone Browse, selected note, first note, summary and restricted flows, scratchpad, quick capture and commands. |
| `notes/Editor.tsx` | Dynamic manuscript, title, count, save state, Write, Split, Read, insertion tools, checklist, links, sharing and conflict copies. Keep blur flush, recovery and the existing debounce. |
| `notes/Capsule.tsx` | Seal form, waiting state, open letter and failure. Keep the server clock and access rules authoritative. No plaintext preview before unlock. |

The structure of these references is reusable. Never import their components from a different plugin. If a second module needs a pattern, extract the generic visual component to the design system with typed props, then connect it to data in each plugin.

## Component and composition index

All following files are under `src/design-system/`. Use direct imports, for example `../../design-system/Primitives` from a module at `src/plugins/id/View.tsx`. Keep the system free of app, adapter, core and plugin imports. Pure shared types and local date utilities are allowed.

| File and export | How to use it |
| --- | --- |
| `tokens.css`, `contract.ts` | Edit semantic variables in CSS. Run `npm run tokens` to generate `tokenNames`, the `Token` union and `token(name)` returning a CSS variable reference. Never hand-edit the generated file. |
| `tokens.ts` | Use `accents` for preference controls. Combine with the typed swatch token. Use `motion.sheet`, `motion.inspector` and `motion.dismissDistance` for gesture surfaces. |
| `Brand.tsx` | `Brand` renders the inline mark and wordmark. Fold by hiding the wordmark at the layout level. |
| `Primitives.tsx` | `Heading` takes title, kicker and trailing actions. `Action` accepts native button props and tone primary, tonal, ghost, danger or plain. It defaults to a non-submitting button. Mark actual submit actions explicitly. |
| `Primitives.tsx` states | `Skeleton` takes label and shape page, ledger, reading or widget. `Problem` takes a message as children and optional retry. `ViewBoundary` takes label and children, isolates a failed render or import and offers a reload. Handle failed writes explicitly in the form. |
| `Surface.tsx` | `Sheet` takes title, close and children. Mount conditionally. It owns viewport tracking, dialog semantics, grip and close. `Tabs` takes a readonly values list, value and set function for a pressed-button group. `Empty` provides the landscape illustration around children. Supply a next action where permitted. |
| `Surface.tsx` progress | `Meter` takes value, max and label for a simple count. Alias it as CountMeter when using both meters in the same file. |
| `Figures.tsx` | `Stat` takes label, formatted value, optional note and children. `Meter` takes label and fractional ratio, optional expected fraction, tone and detail. Use this one for pace or limits. Keep an over-limit value in the text. |
| `Ring.tsx` | `Ring` receives a fraction and optional pixel size. Always accompany this decorative SVG with a value or a named action. |
| `Heat.tsx` | `Heat` takes ordered local dates as range, matching fractional values with null for rest, and optional group for split marks. Preserve its range input and date readout. |
| `Charts.tsx` | `Trend` and `Columns` take label, labels, series and format. Optional axis formatter, height, target and table control the presentation. Each `Series` has stable id, label, values and slot 1–4. A missing value is null. Keep slots stable when filtering. `ticks(low, high, count)` computes axis steps. |
| `Charts.tsx` compact | `Bars` receives rows with id, label, value and optional note plus a formatter. `Spark` takes values and label. Show a numerical summary with compact graphics. Keep units and comparison ranges consistent. |
| `Ledger.tsx` | `Ledger<Row>` takes rows, rowKey, caption and `Column<Row>[]`. Each column has a label and a cell function. Give the identity cell role lead and the amount role figure. Put the named detail action in the lead. Keep the table header in the accessibility tree when rows reflow. |

### Stylesheets and layout recipes

- `../styles/index.css` imports Tailwind and the system layers in order. Keep it free of selectors. `base.css` contains document defaults, controls, forms, flexible structures, graph rules and a shrinking set of inherited selectors. `print.css` carries shared typography, buttons, ink indicators, focus, states, switches and motion overrides. It is active on screen.
- `welcome.css` owns cover, landscape, opening, scene-dial, story, specimen, sample-spaces, endpaper, setup and the completion ring. Use a chapter of text beside one working example. Avoid adding a second full-page illustration inside an operational module.
- `workspace.css` owns desk, rail, toolbar, switch-space, scope feedback, dock, command-window, notifications, directory, panorama, tiles and widget-controls. Use `data-space` private, partner or circle. The dashboard goes from a single phone column to two at tablet size and a wider grid from 1200 px.
- `modules.css` owns the three compositions. Start with `.page` and Heading, then a pressed group if it changes the task. Use `.daily-checks`, `.completion`, `.day-strip` and `.matrix` for tracking. Use `.statement-body`, `.balance`, `.accounts` and Ledger for statement and entry. Use `.notebooks`, `.library`, `.manuscript`, `.writing-tools`, `.paper`, `.proof` and `.prose` for index, writing and reading. Extract reusable layout selectors from domain-specific parents when necessary.
- `life-book.css` is a self-contained stylesheet for the offline HTML export. `core/backup/sovereignExport.ts` imports it as raw text. Keep system colours, local fallbacks and print rules independent of the app shell. Preserve HTML escaping.
- Choose `.stack` for vertical rhythm, `.line` for wrapping groups, `.grow` for the flexible item, `.tight` for related text, `.rule` for siblings, `.split` for independent peers, `.strip` for dates, `.chips` for small choices, `.stats` for figures and `.widget` for dashboard interiors. Use `.panel` sparingly. A heading and rule often suffice.
- Use a real label with `.field`, or `.input` with an accessible name. `.quiet` is secondary text. `.eyebrow` orients. `.scope` explains access. `.pill` has accent, shared, warning and positive variants. Use `.switch-track` and `.switch-knob` with the Radix switch. Prefer semantic controls over click handlers on layout containers.
- Use `settle` for an entering surface, `mark` for the selected underline, `impress` for completion, `open-prompt` for command entry and `breathe` for a waiting skeleton. Tap, reveal, draw, unfold and beat are 160, 380, 600, 850 and 40 ms. Limit stagger to the opening items. The public landscape uses React ViewTransition with startTransition. Keep reduced-motion changes immediate. Reuse the two springs in the motion table of document 02. Reserve the named layers art, tip, nav, dialog and toast for their stated purposes.

## Phase B ledger for core surfaces

These interiors still need composition work. Shared styling already reaches them. Replace each presentation in place. Do not rewrite the data pipeline to obtain a visual change. Complete core access and recovery first because every module depends on those affordances.

| Route or context · file under src/core | Composition and interactions to deliver | Verification |
| --- | --- | --- |
| `/connections` · `connections/Connections.tsx` | Put current memberships and pending requests before creation. Use a short member list beside a permission summary on wide screens, stacked on phones. Keep creation and invite entry inline. **Join [name]** previews the request. **Circle access** and **Personal sharing with [name]** share a review sheet but label the distinct consequences. **Your invitation** needs QR, fragment link, copy feedback and expiry. | Try both identities, decline, approve, change role, grant summaries, revoke, leave and re-enter. Keep raw invite material transient, hashed lookups and two-party approval. Check the user can cancel from every sheet. |
| `/plugins` · `plugins/PluginManagerPage.tsx` | Replace the long card wall with sections for enabled and available modules. One ruled row per module with icon, concise purpose, toggle and current pin. Put reordering handles in a stable lane. Place the Forge entry beside the catalog heading. Preserve the longer accessible name when shortening visible text. | Check empty, two and all modules, pin limit, keyboard reorder, hidden widget preservation and no disabled downloads. Keep the new switch thumb and reduce the debt file. |
| `/forge` · `forge/ForgeStudio.tsx` | Lead with installed definitions. Present blueprints as selectable examples, then a field builder with label, type, unit and removal. Use a narrow live sample alongside the builder on wide screens if it can use local state. Stack field controls at phone width. Keep remove separate from creation. | Install a blueprint, create a custom tracker and revisit it after reload. Preserve IDs, schema checks, existing removal semantics and backup coverage. Never silently purge records. |
| `/p/custom_…` · `forge/CustomModuleView.tsx` | Compose a small tracker from the definition. Use a dated list for text, with a summary and plot for numeric fields. Make **Log [module]** and the **record title** detail sheet use the same field order. Keep widget and capture concise. | Long user labels, units, booleans, missing values, private access, history, soft deletion and restore. No executable user content. |
| `/river` · `river/River.tsx` | Stream uses a date spine and a second column for events. Collapse dates into sticky section headings on phones. Story Mode uses chapter type and a reading measure. Keep the shared 14, 30 and 90 day control. Inspect an event before following its source. | Check day boundaries, disabled sources, empty periods, changed audience and long story print. Never scan historical documents for decoration. |
| `/rituals` · `rituals/Rituals.tsx` | Outside a circle show the existing circle chooser. In a circle use the group name and three deliberately different compositions. Appreciation Jar pairs an envelope form with sealed and opened lists. State of Us gives each prompt its own space and an explicit waiting state. Together Chapter presents the past 30 days as a printable reading page. | Test two participants, clock locks, blind reveal, one outstanding answer, no entries and printable output. Keep hidden material out of the DOM and accessibility tree. |
| `/settings` and `/settings/appearance` · `backup/SettingsBackupPage.tsx` | Use a short section index and a single active panel. On phones use a wrapping or scrollable section control. Group theme and surface, accent, density and reading preferences with an immediate sample. Reuse the six typed accent values. Keep links to all five tab IDs working. | Open a tab by command, navigate directly to another, return by browser history. Exercise text scaling, serif off and both surfaces. Replace old padding, swatches and utility clusters in the same pass. |
| `/settings/automations` · `automations/AutomationsPanel.tsx` | Separate recipes, the trigger and suggestion editor, and Life Areas. Write a rule as a readable sentence before the controls. Stack condition and outcome on phones. Use the same switch as module enablement. | Check off, on, custom actions, dismissed suggestions and area edits. Keep execution local and respect disabled modules. |
| `/settings/backup` · `backup/BackupPanel.tsx` | Split taking data out from bringing it back. Explain complete backup, portable documents and spreadsheet exports before the buttons. Keep **Protect with a passphrase** and **Open encrypted backup** sheets distinct. Use a compact summary of validation, dry run, conflicts and restore result. | Import into a clean sandbox twice, use the wrong passphrase, retry and verify the index refresh. Keep v4 compatibility, archive validation and all export formats. Never place real secrets in samples. |
| `/settings/trash` · `backup/TrashPanel.tsx` | Lead with recovery and time remaining. Group by source with search and existing filters. Keep restore beside each item. Visually separate permanent actions. **Empty Trash permanently** keeps the typed confirmation, count and exit. | Check restore, filtered results, expiry, individual actions and cancelling the destructive sheet. Preserve the 30-day policy. Use fixtures for destructive tests. |
| `/settings/account` · `backup/SettingsBackupPage.tsx`, `ai/ByokPanel.tsx` | Keep identity, timezone and sign-out first. Place optional reflection in its own disclosure with provider, device-local key field, exact redacted preview, prompt, explicit send and result/error. Separate it from ordinary sync. | No outbound provider call on opening. Exercise with a mock only. Keep sign-out cleanup for local key, account indexes and Firestore persistence. |
| Linked items · `links/Related.tsx` | Give outgoing links and backlinks directional labels, short snippets and an inspector action. Wrap long titles. Preserve source navigation as a distinct button. | Restrict to enabled, accessible records in the same space. Check removed links and identical IDs from separate plugins. |
| Shared record controls · `ui/Sharing.tsx` | Separate Sharing, Comments and Totals into compact blocks. Explain audience before changing a cap. Show an aggregate preview before publishing. Keep the reply action next to the thread. | Test private, aggregate, read, contribution and edit scopes. No titles or raw values in summaries. Respect ownership, comment access and item caps. |
| Metadata · `ui/TagInput.tsx` | Provide a labelled input with removable chips and contextual suggestions. Use named buttons, keyboard entry and a clear empty state. | Verify deduplication, navigation around an editor, disabled sources and long tags. |
| Reading and symbols · `ui/Prose.tsx`, `ui/Icon.tsx` | Keep the safe renderer and plugin icon map. Move remaining inline link appearance and icon sizing into semantic classes. Respect reading measure, preformatted overflow, checklists and actionable wiki links. | Test keyboard activation, long unbroken text, code blocks, missing targets and an unknown custom icon. Retain escaping. |

The inspector, generic sheet frame and scope switcher are already migrated. Nested controls such as comments, related records and tags still need the shared cleanup above. Keep the standalone utilities `core/ui/cash.ts`, `core/links/graph.ts`, the local index, registry and repository interfaces. They are domain and formatting dependencies.

## Phase B ledger for the thirteen remaining modules

Every route below uses `/p/<id>`. The table uses paths under `src/plugins/`. Treat each row as a complete migration of every listed file, including its exports for dashboard, command, capture, empty, loading, offline, restricted, error, Undo and long-content states. The menu in a module heading stays connected to its manifest. Disable each optional feature once and check that hidden data survives. Every sheet named below uses the shared Sheet rather than a bespoke overlay.

| ID and files | Wide composition and phone behaviour | Detail, capture and widget obligations |
| --- | --- | --- |
| **tasks** · `tasks/Tasks.tsx` | Today leads with quick entry and a timed focus row. Upcoming groups by local day. Inbox stays easy to scan. Board has parallel lanes on wide screens and one navigable lane at a time on phones. Logbook is a quiet chronology. | Keep **Task details**, focus timer, dates, priority, subtasks, links, stage changes and keyboard moves together. Keep command actions and a compact Today widget with immediate entry. Test offline completion and Undo. |
| **rhythm** · `rhythm/Rhythm.tsx` | Agenda uses a narrow time column and distinct spans for events and time blocks. Countdowns feature a large remaining interval. Put dates above entries on phones. | **New event or countdown** switches among countdown, event and time block. **Record title** opens detail. Keep calendar file import and export, timezone meaning and a concise next-event widget. |
| **body** · `body/Body.tsx` | Today pairs private daily inputs with a plain record of movement and rest. Routines lists the plan and target minutes. On phones keep each label and input together, followed by the reflection. | Reuse DayCheckIn for brief capture, full entry and the summary widget. Preserve routine creation, personal-only isolation and local dates. Avoid judgement, diagnostic advice and alarm colours. |
| **home** · `home/Home.tsx` | Upkeep orders work by room and next action. Assets uses a compact register with secondary detail. On phones lead with room and item, then the due or identification fields. | **Add home entry** switches chore or asset. **Record title** contains upkeep history or asset detail. Keep the freshness calculation and widget, with the next action stated in text. |
| **hearth** · `hearth/Hearth.tsx` | Groceries is a tactile list, Meals a recipe and ingredients spread, Wishlists a private or shared collection with explicit audience. Use sequential reading on phones. | **Add to Hearth** switches grocery, recipe or wishlist. **Record title** follows its type. Keep the shopping widget and add actions. Check secret wishlist anti-peek with a second account, including search, inspector and previews. |
| **people** · `people/People.tsx` | Use a searchable alphabetical or due list with a side detail on wide screens. Phones move from search results into a single detail sheet. Avoid treating relationships as a score. | **Add someone close** and **record title** contain cadence, contact history and gift ideas. Use the existing warmth calculation as a quiet cue. The widget suggests a person to reach out to. Contact creation cannot grant access. |
| **travel** · `travel/Travel.tsx` | Planning, Active and Memory form a trip chronology. Pair date range and itinerary with packing while active. Give the completed trip a reading layout. Phones lead with the next item and packing progress. | **New trip** and Capture share TripForm. Keep in-place stage changes, packing and trip details. Widget prioritizes the active or next trip. Check date boundaries away from home. |
| **library** · `library/Library.tsx` | In Progress, Want, Finished and Shelved are sections of a catalog. Use title and creator as the dominant pair. Keep progress in one aligned column. Phones stack creator and progress below the title. | **Add to library** and **record title** show type-specific fields, progress and notes. Keep the current-work widget and fast add. Use type and rules in place of invented cover art. |
| **decisions** · `decisions/Decisions.tsx` | Decisions uses a dated register with a review column. Principles reads as a short collection of statements. On phones put the next review below the decision. | **New decision or principle** selects the kind. **Record title** pairs expectations with the later outcome and lesson. Keep option editing, review state, capture and the ledger widget. |
| **goals** · `goals/Goals.tsx` | Active uses pace meters with a comparison marker. Resting is quiet. Reached reads as a chronological record. Place the editable quantity next to the meter and stack milestones on phones. | **New goal** and **Edit goal** support A module, A number and Milestones. Keep registry metric providers, manual progress, milestone entry, widget and scope handling. A disabled source must not invent a zero. |
| **analytics** · `analytics/Insights.tsx`, `analytics/Glance.tsx` | Overview starts with the period and one useful comparison. Move from Numbers to Trend, Columns and linked observations. Weekly digest reads as a short letter. On phones put the conclusion before the plot and keep the table reachable. | Insights owns periods, tiles, overlays, related metrics and week. Glance owns snapshots, Numbers, digest lines and dashboard surfaces. Preserve differing units, missing points, visibility and aggregate-only providers. Use fixed series slots and describe normalization. |
| **journal** · `journal/Journal.tsx`, `journal/CheckIn.tsx`, `journal/Questions.tsx` | Journal owns Day, Week and Year. Pair a calendar and manuscript on wide screens, collapse to the selected day on phones. Use a compact month selector and an accessible annual grid. Week is a guided reflection. | CheckIn owns named scales, fields, quick capture and the short widget. Questions owns prompting, asking and blind replies. Keep separate private writing, conflict recovery, revision checks and the two-person reveal rule. The Phase A token change in Journal is preparatory. |
| **scripture** · `scripture/Scripture.tsx`, `scripture/Verses.tsx`, `scripture/Plans.tsx` | Scripture owns Verses, Reading plans, Memory and Prayers. Use a reference index and wide-margin reading page. Let the reader occupy the phone and bring navigation back on demand. Keep recall masking deliberate and prayer entry inline. | Verses owns canon picker, translation, reflection, shared copy, Capture, DailyVerse and commands. Migrate **Keep a verse** in both Scripture and Verses. Plans owns **New reading plan**, plan progress and NextReading. Keep structural metadata only and display user-entered text exclusively. |

## Retirement list and enforcement

### Remove at the last consumer

| Path | Disposition |
| --- | --- |
| `src/core/charts/Charts.tsx` | Temporary forwarder. Move remaining chart imports to `src/design-system/Charts.tsx`, then delete the forwarder and its empty directory. |
| `src/core/ui/Figures.tsx` | Temporary forwarder. Move consumers to `src/design-system/Figures.tsx`, then delete it. Check which Meter each call needs. |
| `src/core/ui/Surface.tsx` | Temporary forwarder. Move remaining consumers to `src/design-system/Surface.tsx`, then delete it. |
| `src/styles/tokens.css` | Already moved to the design system. Do not reintroduce it. |
| `src/styles/index.css` | The old rules already moved. Retain the import manifest. If moving the manifest into the system later, update main.tsx and the stylesheet allowlist together. |
| `src/design-system/base.css` | Retire inherited selectors by owner. Remove `.surface-card` after Settings and Manage modules, `.board` after Tasks, `.month`, `.year`, `.moods` and `.notebooks.wide` after Journal, and `.verse` after Scripture. Check the unused `.circle-rim`. Consolidate duplicated page type, button, tab, focus, inspector and sheet rules with the corresponding system layers. Keep shared graph, paper, seal, library, numeric, print, form and utility styles that are still used. The entire base file is not disposable. |
| `tests/design-debt.json` | Reduce to an empty object. Keep that empty inventory and validator as a permanent gate, or replace the comparison with unconditional rejection once all eight files are clear. |

All remaining route files are in-place migrations, including the plugin manager, account settings and export panels. Do not delete a module, provider, helper or persisted setting to close this list. From repository root run the following before removing a forwarder.

```sh
rg -n 'core/ui/(Figures|Surface)|core/charts/Charts|\./(Figures|Surface)|\./charts/Charts' src tests
rg -n 'surface-card|circle-rim|notebooks wide|className="(board|month|moods|year|verse)"' src
npm run check:deps
```

### How the gates work

- `tests/design.mjs` scans CSS, TS and TSX. It checks the generated token contract, CSS file locations, raw colour functions and hex values, palette utilities, literal layers, missing CSS variables and style bypasses. It also checks CSS spacing, radius and motion literals. Use the named theme layers. The rail width is a local layout variable.
- `tests/design-debt.json` records exact sorted utility occurrences in eight files. They are ByokPanel, AutomationsPanel, SettingsBackupPage, CustomModuleView, PluginManagerPage, Rituals, Decisions and Library. Remove converted occurrences from the file’s array, then delete its key when empty. Never regenerate debt from a failing tree. This is a static check, so review dynamic style construction and layout decisions too.
- `npm run lint` runs Biome then the design check. `npm run check:deps` enforces the system boundary, no cross-plugin imports, no Firebase outside the adapter, shared code independence and cycle prevention. Keep dynamic route, chart, editor and widget imports lazy.
- `tests/unit/design.test.ts` checks 24 palette combinations. `tests/bundle.mjs` rejects eager JavaScript at or above 160,000 gzip bytes, plugin entries or plugin precaching, remote Google Fonts in the entry HTML, missing local art or fonts in the service worker and workbench leakage. Keep the Firebase project assertion intact. Build with normal local configuration. The browser runner forces sandbox mode at serving time.
- `tests/e2e/design.spec.ts` covers nine states in each of six viewport and theme combinations. The fixed clock uses 18 June 2026 with en-GB and Europe/Berlin. Seed generation resets on each call. Wait for real data, fonts and absence of skeletons. Compare cover, home, habits, history, money, ledger, entry, notes and reading. Require no page errors, no horizontal page overflow, no split Overview label and zero axe violations for wcag2a, wcag2aa, wcag21a and wcag21aa. Maximum differing pixel ratio is 0.0007. The interaction tests also cover motion-enabled preview, zero plugin requests there, keyboard capture, saved scene links and returning to All widgets.
- `tests/e2e/continuity.spec.ts`, `connections.spec.ts`, `life.spec.ts`, `modules.spec.ts`, `phase1.spec.ts`, `phase2.spec.ts`, `quota.spec.ts` and `v2.spec.ts` remain required. Preserve the disabled-install check, offline drafts, blind responses, encrypted restoration, money invariants and cross-account isolation. The quota meter is a sandbox read estimate. Its limits are 70 for a cold dashboard, 30 for repeat and 70 for each measured route.

### Baseline workflow

Use the locked Playwright Chromium on macOS for the committed Darwin images. Other operating systems need their own reviewed platform baseline. Keep an intentional visual change separate from a data or routing change when practical. A failed screenshot is a review request. Inspect actual, expected and diff images under `test-results/`, fix unexpected movement, then update only the agreed cases. For a different target substitute the relevant test title after `--grep`.

```sh
npx playwright install chromium
npm run build
npm run test:design
npm run test:design:update -- --grep 'print system 390 light'
git diff --stat -- tests/e2e/design.spec.ts-snapshots
npm run test:design
```

To approve a deliberate whole-system redraw after inspection use `npm run test:design:update` without a filter, inspect all changed images and rerun the comparison without update mode. Build again after every application change. The runner starts Hono on port 4173 using the built output. Keep that port free. Add new named states to the matrix as other modules migrate. Include representative dialogs, long text, denied access and alternate control paths. A fast test should wait for a visible landmark rather than a guessed delay.

### Verification before a separate release

Use Java compatible with the Firestore emulator. On the handoff Mac the local runtime can be selected with `export PATH="$PWD/.firebase/java25/Contents/Home/bin:$PATH"`. Never commit that runtime. The aggregate command below is equivalent to the individual verification sequence and does not publish anything.

```sh
npm run typecheck
npm run lint
npm run check:deps
npm run test
npm run build
npm run audit:bundle
npm run test:rules
npm run test:e2e
# Or run the entire sequence
npm run verify:release
```

Phase A established 107 named tokens, 182 passing unit tests, 27 passing Firestore emulator tests, 44 passing browser tests and 54 screenshot baselines. The eager JavaScript measurement is 137,006 gzip bytes. The seeded quota test reports 66 reads on first opening and 28 on return. Negative access cases intentionally generate emulator permission-denied messages. Judge those by the assertions and process exit status.

Before a live release, complete the thirteen module rows and core ledger, retire the forwarders, clear the utility inventory and rerun the whole suite. Check 1440×900, 820×1180 and 390×844 in light and dark, plus a short laptop viewport, large text, reduced motion, keyboard-only use and phone offline recovery. Inspect real installed PWA safe areas, touch, software keyboard, back navigation, screen reader output, sign-out cleanup and the configured Google popup on authorized test infrastructure. Phase A used Chromium emulation and sandbox authentication. It did not exercise a real identity or a physical device.

Keep hosting and Hono policy aligned, including same-origin assets, popup-compatible COOP and the health check. Check the intended authorized domain before launch. Do not change hosting, billing, rules, auth domains or live data as a side effect of a design test. Confirm the deployment authorization and target in the separate release task. Record the final verification, commit and open issues in the zone-scoped handoff.
