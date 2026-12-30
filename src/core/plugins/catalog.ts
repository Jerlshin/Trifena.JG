import { analytics } from '@plugins/analytics/manifest';
import { goals } from '@plugins/goals/manifest';
import { habits } from '@plugins/habits/manifest';
import { journal } from '@plugins/journal/manifest';
import { money } from '@plugins/money/manifest';
import { notes } from '@plugins/notes/manifest';
import { scripture } from '@plugins/scripture/manifest';
import { tasks } from '@plugins/tasks/manifest';
import { CURRENT_SCHEMA_VERSION } from '@shared/schemas/base';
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
      'Yes-or-no, measured, limits and routines, with heatmaps, rolling consistency and days you kept together.',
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
      'Rolling 30-day consistency + rest & grace skip days',
      'Full-year heatmaps and trends',
      'Connected “Together Days” & summary-only Partner Pulse',
    ],
  },
  {
    id: 'tasks',
    displayName: 'Tasks & Focus',
    shortDescription:
      'Fast capture, subtasks, recurring rules, Today/Upcoming/Kanban views, and shared circle assignment.',
    category: 'productivity',
    icon: 'check-square',
    widgetId: 'tasks.today_focus',
    widgetTitle: 'Today’s Top Focus',
    widgetDescription: 'Calm 3-task highlight list with inline shorthand capture.',
    defaultSize: '2x1',
    supportsSummaryOnlyView: true,
    highlights: [
      'Quick capture with inline date, priority & tag parsing',
      'Inbox, Today, Upcoming & Kanban board views',
      'Recurring task rules & subtask checklists',
      'Optional shared circle assignment & claiming',
    ],
  },
  {
    id: 'notes',
    displayName: 'Notes & Second Brain',
    shortDescription:
      'Markdown notebooks, a pinned scratchpad, [[links]] both ways, safe offline edits, and letters sealed until a day you choose.',
    category: 'productivity',
    icon: 'book-open',
    widgetId: 'notes.scratchpad',
    widgetTitle: 'Pinned Scratchpad',
    widgetDescription: 'Fast debounced Markdown jot pad with conflict-copy protection.',
    defaultSize: '2x2',
    supportsSummaryOnlyView: true,
    highlights: [
      'Private and shared circle notebooks with item permissions',
      'Bidirectional [[links]] across notes, goals & verses',
      'Debounced offline saves with non-destructive conflict copies',
      'Time-Capsule notes sealed until a future date',
    ],
  },
  {
    id: 'money',
    displayName: 'Money & Splits',
    shortDescription:
      'Wallets in any currency, a ledger that never rewrites history, calm budgets, bills, and fair splits with your circle.',
    category: 'finance',
    icon: 'wallet',
    widgetId: 'money.cashflow',
    widgetTitle: 'Cashflow & Split Balance',
    widgetDescription: 'Money in and out this month, and what each wallet holds.',
    defaultSize: '2x1',
    supportsSummaryOnlyView: false,
    highlights: [
      'Exact amounts in 32 currencies, with the exchange rate frozen on the day',
      'Corrections add a reversal, so history always adds up',
      'Budgets with a daily pace, and bills that post in one tap',
      'Split any expense and settle up in the fewest payments',
    ],
  },
  {
    id: 'scripture',
    displayName: 'Scripture & Reflections',
    shortDescription:
      'Keep the passages you are living with: your own text and translation, reflections, cross-references, and gentle reading plans.',
    category: 'reflection',
    icon: 'sparkles',
    widgetId: 'scripture.daily_card',
    widgetTitle: 'Personal Daily Verse',
    widgetDescription: 'Rotates calmly through your own saved verses & reflections offline.',
    defaultSize: '2x1',
    supportsSummaryOnlyView: false,
    highlights: [
      'Book, chapter and verse picker for the 73-book and 66-book canons',
      'You type the words, in any translation. Nothing is fetched',
      'Reading plans you can shift instead of falling behind',
      'Share a highlight with your circle when you choose to',
    ],
  },
  {
    id: 'analytics',
    displayName: 'Insights',
    shortDescription:
      'One honest view across the modules you use: trends, a Sunday digest, and connections only when there is enough data.',
    category: 'analytics',
    icon: 'bar-chart-3',
    widgetId: 'analytics.kpi_strip',
    widgetTitle: 'Cross-Module Insights',
    widgetDescription: 'Shows metrics strictly from plugins you have enabled.',
    defaultSize: '4x1',
    supportsSummaryOnlyView: true,
    highlights: [
      'Shows only the modules you turned on and may see',
      '7, 30 and 90 days, year to date, or your own dates',
      'Possible links need two weeks of paired days and are checked for chance',
      'A Sunday digest that writes itself',
    ],
  },
  {
    id: 'goals',
    displayName: 'Goals & Milestones',
    shortDescription:
      'Personal and shared goals automatically linked to habit momentum, savings wallets, and task milestones.',
    category: 'productivity',
    icon: 'target',
    widgetId: 'goals.progress',
    widgetTitle: 'Active Goals',
    widgetDescription: 'Progress that updates itself from the modules you link.',
    defaultSize: '2x1',
    supportsSummaryOnlyView: true,
    highlights: [
      'Quarterly, yearly & open-ended milestone tracking',
      'Progress that follows your habits, savings or finished tasks',
      'Shared couple/circle goals & wishlists',
      'Calm milestone timelines without red guilt',
    ],
  },
  {
    id: 'journal',
    displayName: 'Mood & Journal',
    shortDescription:
      'A ten-second daily check-in, a weekly reflection, and shared questions where answers stay hidden until you have written yours.',
    category: 'reflection',
    icon: 'heart-handshake',
    widgetId: 'journal.checkin',
    widgetTitle: '10-Second Check-In',
    widgetDescription: 'Private by default with calm tactile mood tags.',
    defaultSize: '2x1',
    supportsSummaryOnlyView: false,
    highlights: [
      'Mood, energy and one line, in about ten seconds',
      'Entries stay in your space. No grant can open them',
      'A weekly reflection that starts from your own week',
      'Questions for your circle that reveal only once you have both answered',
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
    version: '1.0.0',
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
      supportsCircleSharing: spec.id !== 'analytics',
      supportedScopes: spec.supportsSummaryOnlyView
        ? ['private', 'summary_only', 'view_only', 'comment', 'contribute', 'full_edit']
        : ['private', 'view_only', 'comment', 'contribute', 'full_edit'],
      defaultSharedScope: 'private',
      supportsSummaryOnlyView: spec.supportsSummaryOnlyView,
      supportsItemLevelOverride: true,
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
};

export function createDefaultPluginRegistry(): PluginRegistry {
  const registry = new PluginRegistry();
  for (const spec of SPECS) {
    const connect = wire[spec.id];
    if (connect) registry.register(connect(outline(spec)));
  }
  return registry;
}

export const defaultPluginRegistry = createDefaultPluginRegistry();
