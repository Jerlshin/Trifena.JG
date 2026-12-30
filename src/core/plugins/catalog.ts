import { createCustomPluginManifest } from '@core/forge/runtime';
import { analytics } from '@plugins/analytics/manifest';
import { body } from '@plugins/body/manifest';
import { decisions } from '@plugins/decisions/manifest';
import { goals } from '@plugins/goals/manifest';
import { habits } from '@plugins/habits/manifest';
import { hearth } from '@plugins/hearth/manifest';
import { home } from '@plugins/home/manifest';
import { journal } from '@plugins/journal/manifest';
import { library } from '@plugins/library/manifest';
import { money } from '@plugins/money/manifest';
import { notes } from '@plugins/notes/manifest';
import { people } from '@plugins/people/manifest';
import { rhythm } from '@plugins/rhythm/manifest';
import { scripture } from '@plugins/scripture/manifest';
import { tasks } from '@plugins/tasks/manifest';
import { travel } from '@plugins/travel/manifest';
import { CURRENT_SCHEMA_VERSION, type CustomModuleDefinition } from '@shared/schemas/base';
import { z } from 'zod';
import { widgetSizes } from './live';
import { PluginRegistry } from './registry';
import type { PluginCategory, PluginIconName, TrifenaPluginManifest } from './types';

interface Spec {
  id: string;
  displayName: string;
  shortDescription: string;
  category: PluginCategory;
  icon: PluginIconName;
  widgetId: string;
  widgetTitle: string;
  widgetDescription: string;
  defaultSize: '1x1' | '2x1' | '2x2' | '4x1';
  supportsSummaryOnlyView: boolean;
  highlights: string[];
}

const SPECS: readonly Spec[] = [
  {
    id: 'habits',
    displayName: 'Habits & Routines',
    shortDescription:
      'Yes-or-no, measured, limits and anchored routines, with Low-Battery scaling, heatmaps, and Together Days.',
    category: 'wellbeing',
    icon: 'flame',
    widgetId: 'habits.today_ring',
    widgetTitle: 'Today’s Habits & Momentum',
    widgetDescription:
      'Timezone-safe daily tracking with grace/rest days and grouped partner heatmaps.',
    defaultSize: '2x1',
    supportsSummaryOnlyView: true,
    highlights: [
      'Days follow your own calendar, wherever you travel',
      'Time-of-day anchored routines with step-runner & Low-Battery scaling',
      'Rolling 30-day consistency, grace/rest days & full-year heatmaps',
      'Connected “Together Days” & summary-only Partner Pulse',
    ],
  },
  {
    id: 'tasks',
    displayName: 'Tasks & Focus',
    shortDescription:
      'Natural-language capture, subtasks, Focus Timer, recurring rules, Kanban board, and shared circle assignment.',
    category: 'productivity',
    icon: 'check-square',
    widgetId: 'tasks.today_focus',
    widgetTitle: 'Today’s Top Focus',
    widgetDescription: 'Calm highlight list with inline shorthand capture and overdue awareness.',
    defaultSize: '2x1',
    supportsSummaryOnlyView: true,
    highlights: [
      'Rich shorthand capture with date, weekday, repeat, priority & tag parsing',
      'Today, Inbox, Upcoming, Board & Logbook views + 25m Focus Timer',
      'Recurring task rules & subtask checklists',
      'Optional shared circle assignment & claiming',
    ],
  },
  {
    id: 'notes',
    displayName: 'Notes & Second Brain',
    shortDescription:
      'Split-view Markdown notebooks, live dashboard scratchpad, [[links]] both ways, conflict-copy safety, and sealed Time Capsules.',
    category: 'productivity',
    icon: 'book-open',
    widgetId: 'notes.scratchpad',
    widgetTitle: 'Pinned Scratchpad',
    widgetDescription: 'Fast live-editable Markdown jot pad with conflict-copy protection.',
    defaultSize: '2x2',
    supportsSummaryOnlyView: true,
    highlights: [
      'Live Write/Split/Read Markdown editor with fuzzy [[link]] insertion',
      'Inline-editable dashboard Scratchpad & reusable templates',
      'Debounced offline saves with non-destructive conflict copies',
      'Server-clock-locked Time-Capsule letters sealed until Opening Day',
    ],
  },
  {
    id: 'money',
    displayName: 'Money & Splits',
    shortDescription:
      'Multi-currency wallets, Net Worth & 30-day Runway, immutable ledger, Trip Envelopes, bills, and fair splits.',
    category: 'finance',
    icon: 'wallet',
    widgetId: 'money.cashflow',
    widgetTitle: 'Cashflow & Split Balance',
    widgetDescription: 'Money in and out this month, runway, and what each wallet holds.',
    defaultSize: '2x1',
    supportsSummaryOnlyView: false,
    highlights: [
      'Exact integer math in 32 currencies with frozen daily FX snapshots',
      'Net Worth (Cash, Investments & Liabilities) + 30-day liquid runway',
      'Automatic #trip & event envelopes + annualized fixed bill radar',
      'Fair splits with fewest-payment settlement inside circles',
    ],
  },
  {
    id: 'scripture',
    displayName: 'Scripture & Reflections',
    shortDescription:
      'Your own passages and translations offline, Study Chains, Verse Memory studio, Prayer List, and gentle reading plans.',
    category: 'reflection',
    icon: 'sparkles',
    widgetId: 'scripture.daily_card',
    widgetTitle: 'Personal Daily Verse',
    widgetDescription: 'Rotates calmly through your own saved verses & reflections offline.',
    defaultSize: '2x1',
    supportsSummaryOnlyView: false,
    highlights: [
      'Book, chapter & verse picker for 73-book and 66-book canons (zero fetched text)',
      '3-stage cloze Verse Memory studio with spaced-repetition scheduling',
      'Personal & shared Prayer List + topical Study Chains',
      'Synchronized circle reading plans without falling-behind guilt',
    ],
  },
  {
    id: 'analytics',
    displayName: 'Insights',
    shortDescription:
      'Honest cross-module trends, dual-series visual proof overlays, Life-Area balance, and Sunday digests.',
    category: 'analytics',
    icon: 'bar-chart-3',
    widgetId: 'analytics.kpi_strip',
    widgetTitle: 'Cross-Module Insights',
    widgetDescription: 'Shows metrics strictly from plugins you have enabled.',
    defaultSize: '4x1',
    supportsSummaryOnlyView: true,
    highlights: [
      'Shows only the modules you turned on and may see',
      'Dual-series visual overlay to inspect any correlation with your own eyes',
      'Life-Area balance breakdown across your enabled modules',
      'One-tap Sunday digest saved straight to Notes',
    ],
  },
  {
    id: 'goals',
    displayName: 'Goals & Milestones',
    shortDescription:
      'Personal and shared goals automatically linked to habit momentum, savings wallets, library books, and task milestones.',
    category: 'productivity',
    icon: 'target',
    widgetId: 'goals.progress',
    widgetTitle: 'Active Goals',
    widgetDescription: 'Progress that updates itself from the modules you link.',
    defaultSize: '2x1',
    supportsSummaryOnlyView: true,
    highlights: [
      'Quarterly, yearly & open-ended milestone tracking',
      'Live progress linked to habits, savings, tasks, library & custom Forge modules',
      'Shared couple/circle goals with zero silent background writes',
      'Calm milestone timelines without red guilt',
    ],
  },
  {
    id: 'journal',
    displayName: 'Mood & Journal',
    shortDescription:
      'A 10-second Emotion Compass check-in, clickable Year-in-Pixels, weekly reflection, and blind-reveal circle questions.',
    category: 'reflection',
    icon: 'heart-handshake',
    widgetId: 'journal.checkin',
    widgetTitle: '10-Second Check-In',
    widgetDescription: 'Private by default with calm tactile mood tags.',
    defaultSize: '2x1',
    supportsSummaryOnlyView: false,
    highlights: [
      'Emotion Compass + mood, energy and one line in ten seconds',
      'Entries stay behind a hard personal wall — no grant can open them',
      'Clickable Year-in-Pixels & “Before” nostalgia prompts',
      'Blind-reveal circle questions with Markdown keepsake export',
    ],
  },
  {
    id: 'rhythm',
    displayName: 'Time & Countdowns',
    shortDescription:
      'A calm agenda, milestone countdowns, intentional time-blocks, and 100% offline .ics calendar import/export.',
    category: 'life',
    icon: 'calendar',
    widgetId: 'rhythm.upcoming',
    widgetTitle: 'Coming Up',
    widgetDescription: 'Countdowns and gentle agenda highlights without notification clutter.',
    defaultSize: '2x1',
    supportsSummaryOnlyView: true,
    highlights: [
      'Day-by-day milestone countdowns to trips, exams & anniversaries',
      'Calm agenda & focus time-blocks projected onto The River',
      'Portable RFC-5545 .ics calendar import & export offline',
      'Shareable family or partner calendars inside circles',
    ],
  },
  {
    id: 'body',
    displayName: 'Body & Care',
    shortDescription:
      'Private sleep, movement, hydration, recovery & symptom factors packed cleanly into monthly rollups that correlate in Insights.',
    category: 'wellbeing',
    icon: 'activity',
    widgetId: 'body.today',
    widgetTitle: 'Today’s Vitality',
    widgetDescription: 'Fast 1-tap sleep, movement, water & care log behind a personal wall.',
    defaultSize: '2x1',
    supportsSummaryOnlyView: false,
    highlights: [
      '12 monthly rollup docs per year — tiny Spark quota footprint',
      'Sleep hours & movement minutes automatically correlate with Mood in Insights',
      'Bearable-style care, medication & symptom factor tags',
      'Strictly personal-only — protected by hard Firestore rules',
    ],
  },
  {
    id: 'people',
    displayName: 'People & Care',
    shortDescription:
      'Thoughtful personal CRM: keep-in-touch warmth meters, birthdays, favorites, and a year-round gift ideas vault.',
    category: 'life',
    icon: 'users',
    widgetId: 'people.warmth',
    widgetTitle: 'People to Check In With',
    widgetDescription: 'Gentle warmth reminders for the friends and family who matter most.',
    defaultSize: '2x1',
    supportsSummaryOnlyView: true,
    highlights: [
      'Gentle keep-in-touch freshness meters (zero red guilt)',
      '1-tap “Connected today” logging with birthday tracking',
      'Remember coffee orders, sizes, favorites & gift ideas all year',
      'Optional shared family/couple directory inside circles',
    ],
  },
  {
    id: 'travel',
    displayName: 'Travel & Trips',
    shortDescription:
      'Three-phase trip hubs (Planning, Active, Memory) with packing templates, offline booking codes, and Money #trip links.',
    category: 'life',
    icon: 'plane',
    widgetId: 'travel.active',
    widgetTitle: 'Upcoming & Active Trips',
    widgetDescription: 'Packing progress, dates, and quick jump to your current journey.',
    defaultSize: '2x1',
    supportsSummaryOnlyView: true,
    highlights: [
      'Planning, Active & Memory phases with automation hooks',
      'One-tap Carry-On & International packing templates',
      'Offline flight, stay & transit confirmation codes',
      'Pairs seamlessly with Money #trip envelopes & shared circles',
    ],
  },
  {
    id: 'home',
    displayName: 'Home & Assets',
    shortDescription:
      'Cadence-based room & maintenance freshness meters plus an appliance/warranty vault with printable QR labels.',
    category: 'life',
    icon: 'home',
    widgetId: 'home.freshness',
    widgetTitle: 'Home Freshness Rhythm',
    widgetDescription: 'See what needs a refresh soon and keep warranties handy.',
    defaultSize: '2x1',
    supportsSummaryOnlyView: true,
    highlights: [
      'Room-by-room cadence meters (filters, deep cleans, seasonal upkeep)',
      'One-tap “Done today” refresh without rigid overdue guilt',
      'Appliance & document vault with serial numbers & warranty alerts',
      'Generate printable QR labels linking straight to any asset record',
    ],
  },
  {
    id: 'library',
    displayName: 'Library & Learning',
    shortDescription:
      'Books, articles, podcasts, films & courses with progress bars, mood tags, commonplace quotes, and Goals linking.',
    category: 'reflection',
    icon: 'library',
    widgetId: 'library.current',
    widgetTitle: 'Currently Exploring',
    widgetDescription: 'Track current reads, courses, and saved commonplace quotes.',
    defaultSize: '2x1',
    supportsSummaryOnlyView: true,
    highlights: [
      'Shelves for In Progress, Want, Finished & Shelved works',
      'StoryGraph-style mood tags & commonplace quote highlights',
      'Auto-links finished books & courses to Goals & The River',
      'Bidirectional [[links]] into your Notes and Scripture reflections',
    ],
  },
  {
    id: 'decisions',
    displayName: 'Decisions & Ledger',
    shortDescription:
      'Record major choices, assumptions & emotional state — then review outcomes months later and distill operating principles.',
    category: 'reflection',
    icon: 'scale',
    widgetId: 'decisions.ledger',
    widgetTitle: 'Life Ledger',
    widgetDescription: 'Surfaces past decisions due for honest outcome review.',
    defaultSize: '2x1',
    supportsSummaryOnlyView: false,
    highlights: [
      'Capture options, assumptions & emotional state before hindsight edits memory',
      'Automatic 90-day (or custom) outcome review resurfacing',
      'Personal & shared Circle Principles ledger',
      'Private by default in solo space; supports shared Co-Decisions in circles',
    ],
  },
  {
    id: 'hearth',
    displayName: 'Hearth & Wishlists',
    shortDescription:
      'Shared groceries, weekly meal planning (1-tap ingredients to groceries), and server-enforced Secret Gift Wishlists.',
    category: 'life',
    icon: 'utensils',
    widgetId: 'hearth.table',
    widgetTitle: 'Groceries & Table',
    widgetDescription: 'Fast grocery check-off, weekly meals, and surprise-safe wishlists.',
    defaultSize: '2x1',
    supportsSummaryOnlyView: false,
    highlights: [
      'Fast aisle-grouped grocery list synced across solo or circle spaces',
      'Weekly meal plans that push all ingredients to Groceries in one tap',
      'Server-enforced Secret Gift Wishlists — recipients cannot read claimers',
      'Built for couples, roommates, and families without social bloat',
    ],
  },
];

/** What every module shares. `live` adds its views, numbers and adapters. */
function outline(spec: Spec): TrifenaPluginManifest {
  const pending = async () => {
    throw new Error(`${spec.id} has not been wired`);
  };
  return {
    id: spec.id,
    version: '2.0.0',
    schemaVersion: CURRENT_SCHEMA_VERSION,
    highlights: spec.highlights,
    displayName: spec.displayName,
    shortDescription: spec.shortDescription,
    category: spec.category,
    icon: spec.icon,
    defaultEnabled: false,
    requiredPermissions: ['private'],
    settingsSchema: z.object({}),
    defaultSettings: {},
    routes: [
      {
        path: `/p/${spec.id}`,
        title: spec.displayName,
        navLabel: spec.displayName.split(' ')[0],
        icon: spec.icon,
        mobilePinnable: true,
        lazyComponent: pending,
      },
    ],
    dashboardWidgets: [
      {
        widgetId: spec.widgetId,
        title: spec.widgetTitle,
        description: spec.widgetDescription,
        supportedSizes: widgetSizes,
        defaultSize: spec.defaultSize,
        minRequiredScope: spec.supportsSummaryOnlyView ? 'summary_only' : 'view_only',
        lazyComponent: pending,
      },
    ],
    migrationHooks: [],
    sharingCapabilities: {
      supportsCircleSharing: spec.id !== 'analytics' && spec.id !== 'body',
      supportedScopes: spec.supportsSummaryOnlyView
        ? ['private', 'summary_only', 'view_only', 'comment', 'contribute', 'full_edit']
        : ['private', 'view_only', 'comment', 'contribute', 'full_edit'],
      defaultSharedScope: 'private',
      supportsSummaryOnlyView: spec.supportsSummaryOnlyView,
      supportsItemLevelOverride: spec.id !== 'body',
    },
  } as unknown as TrifenaPluginManifest;
}

const wire: Record<string, (outline: TrifenaPluginManifest) => TrifenaPluginManifest> = {
  habits,
  tasks,
  notes,
  money,
  scripture,
  analytics,
  goals,
  journal,
  rhythm,
  body,
  people,
  travel,
  home,
  library,
  decisions,
  hearth,
};

export const BUILTIN_PLUGIN_IDS: readonly string[] = SPECS.map((s) => s.id);

export function createDefaultPluginRegistry(): PluginRegistry {
  const registry = new PluginRegistry();
  for (const spec of SPECS) {
    const connect = wire[spec.id];
    if (connect) registry.register(connect(outline(spec)));
  }
  return registry;
}

/** Sync user-defined Trifena Forge micro-modules dynamically into a PluginRegistry. */
export function syncCustomModules(
  registry: PluginRegistry,
  defs: readonly CustomModuleDefinition[],
): void {
  const desired = new Set(defs.map((d) => d.id));
  for (const existing of registry.getAll()) {
    if (existing.id.startsWith('custom_') && !desired.has(existing.id)) {
      registry.unregister(existing.id);
    }
  }
  for (const def of defs) {
    registry.upsert(createCustomPluginManifest(def));
  }
}

export const defaultPluginRegistry = createDefaultPluginRegistry();
