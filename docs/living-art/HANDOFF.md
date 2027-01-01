# Living art handoff for Claude Code Opus 5.6 xhigh

> Since 1 January 2027 there are three worlds and a print for every hour. The film of colour over the prints (`--weather`) is gone. [ART.md](ART.md) shows how they are made, [ENGINE.md](ENGINE.md) how they are loaded.

Work from the verified tip of `feat/living-art-elevation`, based on Trifena `main` at `adfe7f3`. This is a local design milestone. Preserve the branch, leave `.env.local` alone and keep production unchanged unless separately authorised.

Read the repo instructions, [design brief](README.md), [engine](ENGINE.md), [art sources](ART.md), [IA](../transformation/01-ia-audit-and-architecture.md), [design system](../transformation/02-visual-identity-and-design-system.md), [verification](../transformation/FINAL-VERIFICATION.md#living-art-branch) and [local-first contract](../11-local-first-and-performance.md). Consult docs 00 through 07 before any schema, plugin, route, dependency or deployment change. The next work can stay entirely in the current product model.

## What is complete

The public cover, onboarding handoff, shell, Mood studio, Dashboard, Notes, Money, Habits and The River are the reference implementations. Tasks and Goals also moved totals maintenance into Module options. Remaining pages inherit the sky, paper, controls, navigation and spacing. They still have their own domain compositions to refine. Their reference images protect existing behaviour.

## See the work

```sh
git status --short --branch
arei-memory brief
npm run build
TRIFENA_FORCE_LOCAL_SANDBOX=true HOST=127.0.0.1 PORT=4173 npm start
```

Use [the local sandbox](http://127.0.0.1:4173/) in a fresh browser profile. On the cover try Coast and Evening. Continue locally and finish onboarding. Activate Money and any other modules under Manage modules. Open the palette beside search, switch to River valley and try Paper, then turn the art back up. Settings → Appearance also exposes spacing, type and accents under Feel. Use synthetic records only. Stop the preview before Playwright so it can own port 4173.

Compare the [dashboard](../../tests/e2e/design.spec.ts-snapshots/1440-light-home-darwin.png), [tablet index](../../tests/e2e/design.spec.ts-snapshots/820-dark-notes-darwin.png), [phone statement](../../tests/e2e/design.spec.ts-snapshots/390-light-money-darwin.png) and [River](../../tests/e2e/places.spec.ts-snapshots/820-dark-river-darwin.png). Look at what changes with the task. The horizon, audience, rhythm of type and modest number of primary actions are the constants.

## Start with Tasks

1. Open [Tasks](../../src/plugins/tasks/Tasks.tsx) and the existing [phone board](../../tests/e2e/places.spec.ts-snapshots/390-dark-board-darwin.png). Trace the page, compact `Widget`, quick capture, item deep link, editing sheet, empty states, permissions, drag handles and Focus timer. Keep every existing route and keyboard command.
2. Decide what should be done first. Give quick entry the width of a sentence. Pair Today's short list with the timer at its own height. On a phone put the timer within reach before the list and give Board columns room to scroll inside the board. Keep stage changes available by keyboard. Make the active tab visible when tabs overflow.
3. In the full page branch, use the shape below. Keep the summary-only return before the personal composition. Keep totals inside the existing `ModuleMenu`. Leave data hooks, permission decisions, URLs and save semantics in place.
4. Check the result against Habits and Money for scale, field lengths and the order of controls. Check an empty inbox, many due items, a long title, a completed item, a running timer, a filtered empty result, an offline edit and a circle viewer. Use the 1,000-task fixture in [atmosphere.spec.ts](../../tests/e2e/atmosphere.spec.ts) as the dashboard stress case.
5. Add the new states to [places.spec.ts](../../tests/e2e/places.spec.ts) or a focused spec. Keep full coverage of List, Board, item open, keyboard reorder and the original daily workflow. Finish the review loop below before proceeding.

```tsx
<div className="page broad showcase tasks">
  <Heading title="Tasks" kicker={model.space.title}>
    <ModuleMenu pluginId="tasks">
      <Totals plugin="tasks" />
    </ModuleMenu>
  </Heading>
  <div className="page-stock">
    {/* Existing entry, navigation, filters and task content in reading order */}
  </div>
</div>
```

Adapt the kicker to keep the current local date and audience. Use `page-stock` for one continuous piece of work. For separate index and reading surfaces follow [Notes](../../src/plugins/notes/Notes.tsx). When the screen carries a primary action, put it in `Heading` after Module options. Keep opt-in configuration inside a sheet and consent visible at the actual point of sharing.

## Sequence after Tasks

Work on one domain at a time. Each row includes the page, its empty, loading, denied, recovery and populated states, plus its widget, capture and editing surfaces where they exist. Paths below are relative to `src/`.

| Area and file | Composition to try | Keep intact |
| --- | --- | --- |
| Goals · `plugins/goals/Goals.tsx` | One milestone and next action, progress at reading width. Resting goals in a shorter secondary list. | Registry metrics, manual progress, summaries and reversible state changes |
| Journal · `plugins/journal/Journal.tsx`, `CheckIn.tsx`, `Questions.tsx` | Daybook with one prompt, a narrow reflection and a separate calendar index. | Strictly personal records, quiet rest days, conflict copies |
| Scripture · `plugins/scripture/Scripture.tsx`, `Verses.tsx`, `Plans.tsx` | Marginal references beside reader-entered text. Phone opens a verse as one page. | Structural canon only, never supply a passage. Keep translation and source labels. |
| Time and Body · `plugins/rhythm/Rhythm.tsx`, `plugins/body/Body.tsx` | Dates and countdowns in a vertical margin. Group daily observations around one date. | Local days, units, rest, private health data and explicit value labels |
| Insights · `plugins/analytics/Insights.tsx`, `Glance.tsx` | One comparison at a time with a compact legend and a readable numeric equivalent. | Elective insights, bounded projections, no new history scans. Leave the refresh control clear. |
| People and Connections · `plugins/people/People.tsx`, `core/connections/Connections.tsx` | Quiet directory, separate invitation and permission review. Use names, icons and scope. | Personal address book, mutual approval, fragment invites, access matrix and revocation |
| Rituals · `core/rituals/Rituals.tsx` | A pair of folded letters opening into one shared reading surface. | Both answers stay concealed until policy releases them. No hidden text in the DOM or motion layer. |
| Travel and Upkeep · `plugins/travel/Travel.tsx`, `plugins/home/Home.tsx` | Dated itinerary and a separate packing list. Make the next maintenance action easy to find. | Local dates, currencies, record links and existing circle roles |
| Library and Decisions · `plugins/library/Library.tsx`, `plugins/decisions/Decisions.tsx` | A compact reading list with a bookmark. A decision, its reasons and a dated review. | User-entered metadata, privacy, due dates, filters and history |
| Hearth · `plugins/hearth/Hearth.tsx` | A short shared list and a separate meal page. Bring the add action near the thumb. | Ownership, claim semantics, offline edits and clear status |
| Forge and Manage modules · `core/forge/{ForgeStudio,CustomModuleView}.tsx`, `core/plugins/PluginManagerPage.tsx` | Bounded editor beside a sample. Separate enabling from configuring. | Safe schemas, session filtering, disabled code isolation and preserved data |
| Settings · `core/backup/{SettingsBackupPage,BackupPanel,TrashPanel}.tsx` | Keep Mood studio as the single source. Use a narrow form and group consequential actions by effect. | Export, dry-run restore, trash, sign-out cleanup and secrets handling |

## Contracts for every pass

- Import from the specific file in `src/design-system`. Keep tokens in `tokens.css`, component rules in their existing design-system owner and only imports in `src/styles/index.css`. Regenerate `contract.ts` with `npm run tokens`. Exercise every new primitive in `src/app/Workbench.tsx` on the development-only `/design` route.
- Keep a single `Landscape` in the shell. Do not add a landscape to a module header. A small accent can reuse `Print`. If it can collide with a control, reserve space or omit it. Every data mark needs a text, shape or table equivalent. Meet 4.5:1 for normal text and 3:1 for large type and meaningful control boundaries.
- Retain `loadable`, `SafeView` and `core/plugins/views.ts`. Resolve links and projections through the registry. No cross-plugin imports. Disabled modules must have no UI, listener or chunk download. Do not disable a feature by deleting records.
- Keep `Spaces`, `recordsOf`, `useItems`, `useRows` and `useList` in charge of the current audience. Never infer permission from art, a Scene or an address. Respect `personal_only` and physically separate `/summaries` paths. Do not retain a departing audience's content during navigation.
- Use `useOpenRecord` and `RecordFoot`. Preserve the optimistic outbox, immediate form close, `SettledInput` delay of at least 1,500ms, long-text base revisions, conflict copies, soft deletes and existing restore paths. Keep queries bounded and charts on existing rollups. No Firebase imports in views.
- Preserve local calendar strings and IANA zones, immutable integer minor-unit money and frozen FX snapshots. Keep backups compatible. Avoid new third-party packages, fonts, network art, analytics or a second launcher.

## Review and release checks

1. Exercise a long display name, narrow phone, max text scale, spacing extremes, both materials, folded and labelled rails and all three audience types. Include Paper, reduced motion, keyboard-only use, focus return, offline reload and a cold optional print. Check the actions at the foot of a sheet with the software keyboard open on actual hardware when available.
2. Build before testing. Run `npx playwright test design.spec.ts places.spec.ts atmosphere.spec.ts --project=app` without updating. Use the actual, expected and diff files to review each changed state at 1440×900, 820×1180 and 390×844 in light and dark. Maintain the existing 0.0007 maximum differing pixel ratio. Do not replace a screenshot to conceal a regression. Baselines here are Darwin Chromium.
3. After review, regenerate only the approved cases with a targeted `--update-snapshots` run. Recheck with normal comparisons. Verify headings, overlap, document width, focus, non-colour equivalents and the actual artwork behind text. A passing axe result alone cannot judge the composition.
4. Run the aggregate command below. The local Firestore emulator needs Java. On this Mac its runtime lives in the ignored `.firebase` directory. Leave that runtime untracked.

```sh
PATH="$PWD/.firebase/java25/Contents/Home/bin:$PATH" npm run verify:release
git diff --check
git status --short --branch
```

Record observed results and any hardware or account checks still outstanding in [final verification](../transformation/FINAL-VERIFICATION.md). Keep the eager shell under 160,000 gzip bytes, both optional prints out of precache and every existing quota and speed threshold unchanged. Review the branch and selected paths before committing. Update `arei-memory handoff` with verified facts.
