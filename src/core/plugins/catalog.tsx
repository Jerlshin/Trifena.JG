import { habits } from '@plugins/habits/manifest';
import { notes } from '@plugins/notes/manifest';
import { tasks } from '@plugins/tasks/manifest';
import { type BackupPluginPayload, CURRENT_SCHEMA_VERSION } from '@shared/schemas/base';
import { z } from 'zod';
import { PluginRegistry } from './registry';
import type { PluginCategory, PluginIconName, SpaceContext, TrifenaPluginManifest } from './types';

interface SkeletonSpec {
  id: string;
  deliveryPhase: 2 | 3 | 4;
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

const PHASE_1_CATALOG_SPECS: readonly SkeletonSpec[] = [
  {
    id: 'habits',
    deliveryPhase: 2,
    displayName: 'Habits & Routines',
    shortDescription:
      'Daily tracking (binary, measurable, limit, routines), calendar heatmaps, rolling consistency, and connected grouped charts.',
    category: 'wellbeing',
    icon: 'flame',
    widgetId: 'habits.today_ring',
    widgetTitle: 'Today’s Habits & Momentum',
    widgetDescription:
      'Timezone-safe daily tracking with grace/rest days and grouped partner heatmaps.',
    defaultSize: '2x1',
    supportsSummaryOnlyView: true,
    highlights: [
      'Local calendar date keys (YYYY-MM-DD + IANA timezone)',
      'Rolling 30-day consistency + rest & grace skip days',
      'Full-year heatmaps & trend graphs via monthly rollups',
      'Connected “Together Days” & summary-only Partner Pulse',
    ],
  },
  {
    id: 'tasks',
    deliveryPhase: 2,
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
    deliveryPhase: 2,
    displayName: 'Notes & Second Brain',
    shortDescription:
      'Clean Markdown notebooks, pinned scratchpad, [[bidirectional]] links, conflict-safe offline saves, and Time-Capsule notes.',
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
    deliveryPhase: 3,
    displayName: 'Money & Splits',
    shortDescription:
      'Multi-currency integer-unit ledger (EUR, IDR, INR, USD+), lazy daily FX snapshots, monthly budgets, and unlimited shared splits.',
    category: 'finance',
    icon: 'wallet',
    widgetId: 'money.cashflow',
    widgetTitle: 'Cashflow & Split Balance',
    widgetDescription: 'Currency-aware integer minor units with frozen FX snapshots.',
    defaultSize: '2x1',
    supportsSummaryOnlyView: false,
    highlights: [
      'ISO-4217 currency-aware minor units (0/2/3 decimals)',
      'Lazy daily cached FX rates + manual override fallback',
      'Unlimited multi-currency shared splits & settlements',
      'Immutable ledger + monthly rollup trends & CSV export',
    ],
  },
  {
    id: 'scripture',
    deliveryPhase: 4,
    displayName: 'Scripture & Reflections',
    shortDescription:
      'Granular 73-book Catholic & 66-book reference picker for your own verses (RSV-2CE, custom), reflections, study codes, and reading plans.',
    category: 'reflection',
    icon: 'sparkles',
    widgetId: 'scripture.daily_card',
    widgetTitle: 'Personal Daily Verse',
    widgetDescription: 'Rotates calmly through your own saved verses & reflections offline.',
    defaultSize: '2x1',
    supportsSummaryOnlyView: false,
    highlights: [
      'Zero external Bible API or copyright constraints',
      'Structured 73-book Book → Chapter → Verse picker',
      'Any translation tag (RSV-2CE, NABRE, ESV, custom)',
      'Personal reading plans & verse-to-journal linking',
    ],
  },
  {
    id: 'analytics',
    deliveryPhase: 3,
    displayName: 'Unified Analytics',
    shortDescription:
      'Dynamically discovers enabled plugins for KPI tiles, 7D/30D/90D/YTD trends, shared comparisons, and local cross-module insights.',
    category: 'analytics',
    icon: 'bar-chart-3',
    widgetId: 'analytics.kpi_strip',
    widgetTitle: 'Cross-Module Insights',
    widgetDescription: 'Shows metrics strictly from plugins you have enabled.',
    defaultSize: '4x1',
    supportsSummaryOnlyView: true,
    highlights: [
      'Zero-coupling dynamic discovery via analyticsProvider',
      'Unified 7D / 30D / 90D / YTD range switcher',
      'Privacy-preserving local correlation experiments',
      'Sunday Automated Weekly Digest generator',
    ],
  },
  {
    id: 'goals',
    deliveryPhase: 4,
    displayName: 'Goals & Milestones',
    shortDescription:
      'Personal and shared goals automatically linked to habit momentum, savings wallets, and task milestones.',
    category: 'productivity',
    icon: 'target',
    widgetId: 'goals.progress',
    widgetTitle: 'Active Goals',
    widgetDescription: 'Live progress linked via Core Shell metric contracts.',
    defaultSize: '2x1',
    supportsSummaryOnlyView: true,
    highlights: [
      'Quarterly, yearly & open-ended milestone tracking',
      'Auto-linked progress from Habits, Money & Tasks',
      'Shared couple/circle goals & wishlists',
      'Calm milestone timelines without red guilt',
    ],
  },
  {
    id: 'journal',
    deliveryPhase: 4,
    displayName: 'Mood & Journal',
    shortDescription:
      '10-second daily mood/energy check-in, gratitude prompts, weekly reflection wizard, and optional blind-reveal partner prompt.',
    category: 'reflection',
    icon: 'heart-handshake',
    widgetId: 'journal.checkin',
    widgetTitle: '10-Second Check-In',
    widgetDescription: 'Private by default with calm tactile mood tags.',
    defaultSize: '2x1',
    supportsSummaryOnlyView: true,
    highlights: [
      'Ultra-fast 10-second mood + energy + tag check-in',
      'Strict private-by-default journal entries',
      'Weekly reflection wizard tied to Sunday Digest',
      'Optional blind-reveal shared partner question',
    ],
  },
];

function createSkeletonManifest(spec: SkeletonSpec): TrifenaPluginManifest {
  const emptyExport = async (_context: SpaceContext): Promise<BackupPluginPayload> => ({
    pluginId: spec.id,
    schemaVersion: CURRENT_SCHEMA_VERSION,
    exportedAt: new Date().toISOString(),
    records: {},
  });

  return {
    id: spec.id,
    version: '0.1.0-phase1',
    schemaVersion: CURRENT_SCHEMA_VERSION,
    deliveryPhase: spec.deliveryPhase,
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
        lazyComponent: async () => {
          const { PhasePreviewCard } = await import('./PhasePreviewCard');
          return {
            default: ({ context }) => (
              <PhasePreviewCard
                pluginId={spec.id}
                title={spec.displayName}
                description={spec.shortDescription}
                phase={spec.deliveryPhase}
                icon={spec.icon}
                highlights={spec.highlights}
                context={context}
                mode="route"
              />
            ),
          };
        },
      },
    ],
    dashboardWidgets: [
      {
        widgetId: spec.widgetId,
        title: spec.widgetTitle,
        description: spec.widgetDescription,
        supportedSizes: spec.defaultSize === '4x1' ? ['2x1', '4x1'] : ['1x1', '2x1', '2x2'],
        defaultSize: spec.defaultSize,
        minRequiredScope: spec.supportsSummaryOnlyView ? 'summary_only' : 'view_only',
        lazyComponent: async () => {
          const { PhasePreviewCard } = await import('./PhasePreviewCard');
          return {
            default: ({ context, size }) => (
              <PhasePreviewCard
                pluginId={spec.id}
                title={spec.widgetTitle}
                description={spec.widgetDescription}
                phase={spec.deliveryPhase}
                icon={spec.icon}
                highlights={spec.highlights}
                context={context}
                mode="widget"
                size={size}
              />
            ),
          };
        },
      },
    ],
    exportAdapter: {
      exportJson: emptyExport,
    },
    importAdapter: {
      dryRunImport: async (_ctx, payload) => {
        const count = Object.values(payload.records).reduce((sum, list) => sum + list.length, 0);
        return { toInsert: count, toUpdate: 0, toSkip: 0, warnings: [] };
      },
      commitImport: async () => ({ imported: 0, skipped: 0 }),
    },
    migrationHooks: [],
    sharingCapabilities: {
      supportsCircleSharing: true,
      supportedScopes: spec.supportsSummaryOnlyView
        ? ['private', 'summary_only', 'view_only', 'comment', 'contribute', 'full_edit']
        : ['private', 'view_only', 'comment', 'contribute', 'full_edit'],
      defaultSharedScope: 'private',
      supportsSummaryOnlyView: spec.supportsSummaryOnlyView,
      supportsItemLevelOverride: true,
    },
  };
}

export function createDefaultPluginRegistry(): PluginRegistry {
  const registry = new PluginRegistry();
  for (const spec of PHASE_1_CATALOG_SPECS) {
    const manifest = createSkeletonManifest(spec);
    registry.register(
      spec.id === 'habits'
        ? habits(manifest)
        : spec.id === 'tasks'
          ? tasks(manifest)
          : spec.id === 'notes'
            ? notes(manifest)
            : manifest,
    );
  }
  return registry;
}

export const defaultPluginRegistry = createDefaultPluginRegistry();
