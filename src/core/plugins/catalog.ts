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
  instrument?: boolean;
  sky?: boolean;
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
      'Yes or no, an amount, a limit, or a routine step by step',
      'Rest days and breaks that never count against you',
      'Thirty days at a glance and a whole year on one page',
      'Together Days with people you choose',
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
    instrument: true,
    highlights: [
      'One typed line sets the day, repeat, priority and tags',
      'Today, Upcoming, Inbox, Board and Logbook',
      'Projects, subtasks and tasks that repeat your way',
      'Plan the day against the hours you have',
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
    instrument: true,
    highlights: [
      'Markdown with [[links]] in both directions',
      'Folders, tags and a pinned note on your dashboard',
      'Two texts that clash are both kept',
      'Letters that open on a day you choose',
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
      'Exact amounts in 32 currencies, at the rate of the day',
      'What is left until payday, and your pace this month',
      'Budgets, bills, trips and bank statements from a file',
      'Fair splits in a circle, settled with few payments',
    ],
  },
  {
    id: 'scripture',
    displayName: 'Scripture & Reflections',
    shortDescription:
      'Your own passages and translations offline, learning by heart, prayers, and reading plans that wait for you.',
    category: 'reflection',
    icon: 'sparkles',
    widgetId: 'scripture.daily_card',
    widgetTitle: 'Personal Daily Verse',
    widgetDescription: 'Rotates calmly through your own saved verses & reflections offline.',
    defaultSize: '2x1',
    supportsSummaryOnlyView: false,
    sky: true,
    highlights: [
      'Your own passages, for 66 or 73 books',
      'Reading plans that wait for you',
      'Learn a verse by heart, a few minutes a day',
      'Prayers with their story, alone or in a circle',
    ],
  },
  {
    id: 'analytics',
    displayName: 'Insights',
    shortDescription:
      'What your modules say together: links between two things, your week on one page, and your areas of life.',
    category: 'analytics',
    icon: 'bar-chart-3',
    widgetId: 'analytics.kpi_strip',
    widgetTitle: 'Cross-Module Insights',
    widgetDescription: 'Shows metrics strictly from plugins you have enabled.',
    defaultSize: '4x1',
    supportsSummaryOnlyView: true,
    highlights: [
      'Only what you turned on and may see',
      'Ask whether two things go together',
      'Your week on one page, then months and years',
      'Days that touched each area of life',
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
      'Reach, reduce or keep up a number, or follow milestones',
      'Counts by itself with habits, savings, tasks and books',
      'A forecast from your own last weeks',
      'Goals to share with a circle',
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
    instrument: true,
    highlights: [
      'Mood, energy and one line in ten seconds',
      'Nobody else can ever open a page',
      'A year in colours, and this day in earlier years',
      'Circle questions whose answers open together',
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
      'Agenda and week, with plans from other modules',
      'Countdowns to trips, exams and anniversaries',
      'Time blocks for what matters',
      'Calendar files in and out',
    ],
  },
  {
    id: 'body',
    displayName: 'Body & Care',
    shortDescription: 'Sleep, movement, training, water, medicines and how you feel, kept private.',
    category: 'wellbeing',
    icon: 'activity',
    widgetId: 'body.today',
    widgetTitle: 'Today’s Vitality',
    widgetDescription: 'Fast 1-tap sleep, movement, water & care log behind a personal wall.',
    defaultSize: '2x1',
    supportsSummaryOnlyView: false,
    instrument: true,
    highlights: [
      'Sleep, movement, water and care in a few taps',
      'Training with sets, weights and your bests',
      'Medicines, and when to refill them',
      'Private for good. It cannot be shared',
    ],
  },
  {
    id: 'people',
    displayName: 'People & Care',
    shortDescription:
      'Keep in touch with the people who matter: last contact, birthdays, what they like, and gift ideas.',
    category: 'life',
    icon: 'users',
    widgetId: 'people.warmth',
    widgetTitle: 'People to Check In With',
    widgetDescription: 'Gentle warmth reminders for the friends and family who matter most.',
    defaultSize: '2x1',
    supportsSummaryOnlyView: true,
    highlights: [
      'Who you would like to hear from again',
      'Birthdays and other dates in time',
      'What they like, gift ideas and things to ask',
      'Contacts from a file on your phone',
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
      'Planning, on the way, and looking back',
      'Packing lists, bookings and codes without a connection',
      'A budget that knows what you spent',
      'Trips to share with a circle',
    ],
  },
  {
    id: 'home',
    displayName: 'Home & Assets',
    shortDescription:
      'What your home needs and when, and your devices with papers, warranty and printable labels.',
    category: 'life',
    icon: 'home',
    widgetId: 'home.freshness',
    widgetTitle: 'Home Freshness Rhythm',
    widgetDescription: 'See what needs a refresh soon and keep warranties handy.',
    defaultSize: '2x1',
    supportsSummaryOnlyView: true,
    highlights: [
      'What each room needs, and when',
      'Turns for whoever lives with you',
      'Devices with papers, warranty and costs',
      'Labels to print and scan',
    ],
  },
  {
    id: 'library',
    displayName: 'Library & Learning',
    shortDescription:
      'Books, films, podcasts, courses and more: where you are, what comes next, and the lines worth keeping.',
    category: 'reflection',
    icon: 'library',
    widgetId: 'library.current',
    widgetTitle: 'Currently Exploring',
    widgetDescription: 'Track current reads, courses, and saved commonplace quotes.',
    defaultSize: '2x1',
    supportsSummaryOnlyView: true,
    highlights: [
      'Books, films, courses, series and more',
      'Reading days, pace and time left',
      'Quotes with page and thought',
      'Bring your list from Goodreads or StoryGraph',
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
      'Options, reasons and what you expect, before you know',
      'A look back when the day comes',
      'How often you were right when you felt sure',
      'Principles you live by, alone or in a circle',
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
      'Groceries by aisle, ticked together in the shop',
      'A week of meals that fills the list',
      'Wishes the others can claim in secret',
      'For couples, families and shared flats',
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
        instrument: spec.instrument,
        sky: spec.sky,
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
