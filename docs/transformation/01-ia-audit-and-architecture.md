# Finding your way through Trifena

Phase A · Information architecture · Starting point `40fa37e`

The first question on opening Trifena is usually small. Can I check off a walk, record what I spent on the way home, or find something I wrote? Even with sixteen modules and a dozen custom ones, the distance to those actions should stay short. A second question matters more before saving anything. Who will see it?

## What the audit found

This is a product and code review, without usage analytics or claims about observed user behaviour. The evidence spans the initial product brief, architecture, access model, roadmap and v2 verification notes, then the runtime from authentication to the repository adapters, Firestore rules, offline store, exports and seeded browser journeys. The existing data boundaries are unusually valuable. They give the interface a structure it can show.

| Starting point in v2 | Friction or risk | Phase A decision |
| --- | --- | --- |
| SignInScreen | A visitor had to trust a sign-in control before seeing what a private space meant. | Let them try local toggles, logging, writing and aggregate consent on the cover. Keep the real sign-in action within reach. |
| OnboardingFlow and starter registry | A preset, an empty start and sixteen switches gave unequal clues about what could be undone. | Establish personal defaults first. Make presets editable starting points. Review the selection and currency before writing. |
| AppShell and catalog | A long ordered list competed with Dashboard, River, settings and tools. The useful bottom destinations slipped below the fold. | Cap rail shortcuts at five. Reserve a separate group for managing access, modules and account settings. Give overflow one searchable command path and one visual directory. |
| Phone navigation | Pin slots, an empty selection, Plugins and More made it difficult to predict where a destination would appear. The household module could read as a second Home. | Keep Home and Settings fixed. Deduplicate the two personal shortcuts. Label household work Upkeep. Put the full directory in the toolbar. |
| Tablet | A narrow desktop rail truncated words while a phone dock left the writing area and landscape width underused. | Stack labels below symbols on a compact rail. Keep the option to fold it. Reflow the contents independently of the rail. |
| Dashboard and Scenes | Changing the set of widgets was easily confused with reorganising a grid or enabling a module. A scene bookmark could keep asserting itself. | Put Scenes beside Customize on the personal dashboard. Offer All widgets inside Scenes. Consume a saved scene link once and replace it with the dashboard URL. |
| Low-Battery Mode and Automations | A temporary request for a lighter day looked like a permanent preference. Local suggestions and system failures competed for attention. | Give the temporary mode a pressed control and a way back. Suggestions have one action and a dismissal. Recipes live in settings. |
| River, Insights and module charts | Three historical views asked for similar attention with different questions. | The River tells what happened. Insights compares domains. A module owns its numbers, filters and corrections. |
| Space switcher, Connections, People and Rituals | Visiting a shared personal profile looked too much like joining a circle. A contact record could be mistaken for an access grant. Rituals could appear outside a circle. | Make audience persistent in the toolbar and banner. Keep permissions in Connections. People manages personal reminders. Only circle navigation offers Us · Rituals. |
| Plugins, sub-features, Forge and widgets | Four ways to change what is visible sounded like four ways to change what is stored. | Use Manage modules for enablement, ordering and pins. Module options govern features. Forge defines a new module. Customize changes the visible dashboard. |
| Command palette, quick capture and deep links | Search and entry were separate starts. Switching after typing could lose the thought. Backup commands could land on Appearance. | Offer capture with the query intact. Show the destination and audience before submission. Open the requested settings tab. Preserve direct module and item URLs. |
| Inspector, backlinks and comments | A reference often needs a glance. A full navigation loses the original scroll position. | Inspect in place, then offer an explicit jump. Keep discussion attached to a record and subject to its permissions. |
| Settings, Trash, BYOK and backup | Recovery and export were hidden behind general configuration. Personal keys had little reason to appear during everyday capture. | Name Backup in navigation and commands. Keep Trash beside it. Keep optional key controls inside Account. |
| Habits, Money and Notes | Similar panel grids flattened the distinction between a tap, a reconciliation and a sustained writing session. | Design around a dated checklist, a statement and a manuscript. Each keeps its own useful density. |
| Shared routes and offline loading | Empty, denied, waiting and disconnected views could send people to the same action. | Show progress by page shape, name the missing permission context, retain the shell on view failure, and distinguish connection loss from a refused write. |

## Spatial model

**Space determines the audience.** A lock identifies Mine. A person identifies a partner’s Shared profile, with permissions granted by that person. A group identifies a circle, with a role and per-module scope. Us refers to work inside the selected circle. A couple can have both a shared profile and a circle. Neither selection implies the other.

**The dashboard determines what is useful now.** A Scene selects a saved layout, accent, density and default capture context where defined. The six starting scenes cover morning, focused work, travel, evening, weekly review and time together. Choosing Couple Night still requires an explicit space switch to work in a circle. Low-Battery Mode can lighten the day without altering the module list. Switching off a module preserves records. Removing a widget only edits its layout.

**The module owns the work.** Opening a dashboard widget goes to its module. The module owns detailed history, editors and sub-feature toggles. Shared indexes and registries let a record be found elsewhere without opening every module. A two-module account sees two shortcuts. A full account sees the first five in configured order, with the fifth yielding to an active overflow module. The full set remains in All modules and search.

### Destinations and contract

| Path | Primary job | Contextual entry |
| --- | --- | --- |
| `/` before sign-in | Experience the product, decide whether to sign in | Modules, Together and Your data are anchors within a single page. The preview resets on reload. |
| `/` on first access | Name, currency, appearance, modules, review | A single onboarding flow precedes the workspace. |
| `/` after setup | Act on today’s widgets | Home on the dock, Dashboard on the rail, the return from a Scene. |
| `/scene/$sceneId` | Apply a saved scene and return home | Bookmark or device shortcut. Unknown IDs return home without creating anything. |
| `/river` | Browse events across enabled sources | Stream and Story Mode share a period selector and inspector. |
| `/p/$pluginId` | Work in a module or custom module | Directory, pin, widget or command. Subview and item URL forms stay registered. Existing local tabs retain local state, so a tab change does not promise a new URL. |
| `/p/analytics` | Compare patterns and review a weekly digest | Opt-in Insights uses the same navigation rules as other modules. |
| `/rituals` | Give appreciation, reflect together, read a chapter | Circle only in navigation. A direct visit outside a circle offers a way to choose one. |
| `/connections` | Invite, review, approve, grant and revoke | Switch space offers a route to access management. Invite material stays in a fragment. |
| `/plugins` | Choose modules, reorder and pin | Manage modules retains the old URL for bookmarks. |
| `/forge` | Build or install a custom definition | Manage modules, directory and keyboard shortcut through search. Installed definitions appear with their peers. |
| `/settings` and `/settings/$tab` | Appearance, automations, backup, trash, account | Avatar opens account. Backup command opens backup. Account includes optional personal provider configuration. |
| `/design` | Exercise real primitives with sample values | Development entry only, outside user data and production routing. |

### Device behaviour

- **Phone through 767 px.** A safe-area dock reserves the centre for capture. The slots beside it use pins then enabled modules, with Manage modules and River as fallbacks. The toolbar keeps audience, search, profile and More available. Large lists become rows, ledger support cells flow below the principal pair, and Notes alternates between index and paper. Dialogs clear the keyboard using the visual viewport. A persistent offline notice carries the status when the small toolbar loses its text.
- **Tablet from 768 through 1050 px.** Keep labelled destinations near the edge and full actions in the toolbar. Use one reading column where a second would crowd the work. Dates, charts and ledger columns respond to available space. The dashboard uses its own saved device layout.
- **Laptop above 1050 px.** Use a 15 rem rail with optional collapse, scoped toolbar, full module heading and a contextual inspector. Split a list from its detail only when both sides remain usable.
- **Wide desktop.** Spend spare width on comparisons, longer plot axes and parallel panels. Limit reading measure. The dashboard can show multiple widgets across while the active date and scene stay above the grid.

### Journeys to preserve

1. A new owner turns everything off, creates a single custom tracker through Manage modules, and returns to an uncluttered dashboard. New tracker data uses the same ownership and export path.
2. A returning owner presses ⌘K or Ctrl+K, types a thought, selects Capture and checks the destination. N opens capture directly outside editors. The plus button does the same on a phone. Escape dismisses transient work. The left bracket folds the rail. G then D or R opens Dashboard or River.
3. A person opens a shared profile while looking at Habits. Keep Habits if permitted. A totals-only grant can display only the published aggregate. Otherwise return to the safe destination. A separate circle permits collaboration where granted. Return to Mine from the banner without editing membership.
4. An offline writer edits a note, switches away, reconnects and finds either the saved revision or a recoverable copy. A money correction remains an auditable adjustment. Undo means the domain’s supported reversal. Neither journey may bypass domain safeguards.
5. An owner restores an archive, checks the result, and reopens a module. Keep import preview, revision protection, index clearing and Trash recovery independent from display settings.

## What remains a hypothesis

The five-shortcut limit and the location of More are design choices. In a moderated test, ask someone with two modules and someone with all sixteen to locate a sixth module, switch back from a shared profile, recall who will see a capture, and restore a removed widget. Record wrong turns, scope errors, keyboard traps and time to first action with consent. A mistaken audience is a release blocker even when the page looks correct. No telemetry was added.

The catalog still uses longer names in some settings and command results. The remaining page interiors and their local tab hierarchies are assigned in [the migration ledger](HANDOFF.md). Keep stable identifiers and links while refining their visible names.
