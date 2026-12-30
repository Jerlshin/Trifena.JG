import type { Item } from '@core/data/items';
import { entityUri } from '@core/links/types';
import {
  activityPoints,
  adapters,
  everyItem,
  readable,
  rootOf,
  sum,
  weekRange,
  widgetSizes,
  within,
} from '@core/plugins/live';
import type { PluginIconName, TimelineEvent, TrifenaPluginManifest } from '@core/plugins/types';
import { CURRENT_SCHEMA_VERSION, type CustomModuleDefinition } from '@shared/schemas/base';
import { z } from 'zod';
import type { ForgeRecordPayload } from './CustomModuleView';

export type { ForgeRecordPayload } from './CustomModuleView';

export interface ForgeTemplate {
  id: string;
  displayName: string;
  shortDescription: string;
  icon: PluginIconName;
  areaId: string;
  cadence: CustomModuleDefinition['cadence'];
  widgetStyle: CustomModuleDefinition['widgetStyle'];
  primaryMetricField?: string;
  sharingTier: CustomModuleDefinition['sharingTier'];
  fields: CustomModuleDefinition['fields'];
}

export const FORGE_TEMPLATES: readonly ForgeTemplate[] = [
  {
    id: 'custom_espresso',
    displayName: 'Espresso Dial-In',
    shortDescription: 'Log beans, grind setting, shot time, and taste notes for every pull.',
    icon: 'utensils',
    areaId: 'growth',
    cadence: 'daily_log',
    widgetStyle: 'latest',
    primaryMetricField: 'rating',
    sharingTier: 'personal_only',
    fields: [
      { key: 'roaster', label: 'Bean / Roaster', kind: 'text', required: true },
      { key: 'grind', label: 'Grind setting', kind: 'number' },
      { key: 'dose_g', label: 'Dose', kind: 'number', unit: 'g' },
      { key: 'yield_g', label: 'Yield', kind: 'number', unit: 'g' },
      { key: 'rating', label: 'Taste (1-5)', kind: 'scale' },
    ],
  },
  {
    id: 'custom_plants',
    displayName: 'Plant Care',
    shortDescription: 'Track houseplants, watering logs, fertilizer, and light spots.',
    icon: 'sparkles',
    areaId: 'home',
    cadence: 'collection',
    widgetStyle: 'counter',
    sharingTier: 'circle_and_grant',
    fields: [
      { key: 'room', label: 'Room', kind: 'text' },
      { key: 'watered', label: 'Watered today', kind: 'boolean' },
      {
        key: 'light',
        label: 'Light',
        kind: 'select',
        options: ['Bright indirect', 'Direct sun', 'Low light'],
      },
      { key: 'health', label: 'Vitality (1-5)', kind: 'scale' },
    ],
  },
  {
    id: 'custom_car_fuel',
    displayName: 'Car Fuel & Service',
    shortDescription: 'Record odometer, fuel fills, cost, and service receipts.',
    icon: 'home',
    areaId: 'finance',
    cadence: 'daily_log',
    widgetStyle: 'sparkline',
    primaryMetricField: 'liters',
    sharingTier: 'circle_and_grant',
    fields: [
      { key: 'odometer', label: 'Odometer', kind: 'number', unit: 'km' },
      { key: 'liters', label: 'Fuel', kind: 'number', unit: 'L' },
      { key: 'cost', label: 'Cost (minor units)', kind: 'currency' },
      {
        key: 'kind',
        label: 'Type',
        kind: 'select',
        options: ['Fuel', 'Service', 'Inspection', 'Tires'],
      },
    ],
  },
  {
    id: 'custom_practice',
    displayName: 'Music & Craft Practice',
    shortDescription: 'Track daily practice minutes, piece focus, and flow quality.',
    icon: 'flame',
    areaId: 'growth',
    cadence: 'daily_log',
    widgetStyle: 'sparkline',
    primaryMetricField: 'minutes',
    sharingTier: 'personal_only',
    fields: [
      { key: 'piece', label: 'Piece / Drill', kind: 'text', required: true },
      { key: 'minutes', label: 'Duration', kind: 'number', unit: 'min' },
      { key: 'bpm', label: 'Tempo', kind: 'number', unit: 'bpm' },
      { key: 'focus', label: 'Focus (1-5)', kind: 'scale' },
    ],
  },
  {
    id: 'custom_symptoms',
    displayName: 'Symptom & Trigger Diary',
    shortDescription:
      'Private log of energy, triggers, and relief notes that correlates in Insights.',
    icon: 'activity',
    areaId: 'health',
    cadence: 'daily_log',
    widgetStyle: 'sparkline',
    primaryMetricField: 'severity',
    sharingTier: 'personal_only',
    fields: [
      { key: 'symptom', label: 'Symptom', kind: 'text', required: true },
      { key: 'severity', label: 'Severity (1-5)', kind: 'scale' },
      { key: 'trigger', label: 'Possible trigger', kind: 'text' },
      { key: 'relieved', label: 'Improved after rest', kind: 'boolean' },
    ],
  },
  {
    id: 'custom_freelance',
    displayName: 'Freelance Hours',
    shortDescription: 'Lightweight client session hours & deliverables log.',
    icon: 'target',
    areaId: 'work',
    cadence: 'daily_log',
    widgetStyle: 'counter',
    primaryMetricField: 'hours',
    sharingTier: 'personal_only',
    fields: [
      { key: 'client', label: 'Client / Project', kind: 'text', required: true },
      { key: 'hours', label: 'Hours', kind: 'number', unit: 'h' },
      { key: 'billable', label: 'Billable', kind: 'boolean' },
    ],
  },
];

const VALID_ICONS = new Set<PluginIconName>([
  'flame',
  'check-square',
  'book-open',
  'wallet',
  'sparkles',
  'bar-chart-3',
  'target',
  'heart-handshake',
  'calendar',
  'activity',
  'users',
  'plane',
  'home',
  'library',
  'scale',
  'utensils',
  'layers',
]);

export function sanitizeForgeId(name: string): string {
  const slug = name
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '_')
    .replace(/^_+|_+$/g, '')
    .slice(0, 20);
  const safe = slug.length >= 2 ? slug : `tracker_${Math.random().toString(36).slice(2, 6)}`;
  return `custom_${safe}`;
}

export function createCustomPluginManifest(def: CustomModuleDefinition): TrifenaPluginManifest {
  const icon: PluginIconName = VALID_ICONS.has(def.icon as PluginIconName)
    ? (def.icon as PluginIconName)
    : 'layers';
  const metricField =
    def.fields.find((f) => f.key === def.primaryMetricField) ??
    def.fields.find((f) => f.kind === 'number' || f.kind === 'scale');

  return {
    id: def.id,
    version: '2.0.0',
    schemaVersion: CURRENT_SCHEMA_VERSION,
    highlights: [
      `Custom Forge module (${def.fields.length} fields)`,
      def.cadence === 'daily_log'
        ? 'Daily log + Insights correlation'
        : 'Structured personal collection',
      'Included automatically in Backups, The River & [[links]]',
    ],
    displayName: def.displayName,
    shortDescription:
      def.shortDescription || `Custom micro-module with ${def.fields.length} fields.`,
    category: 'custom',
    icon,
    defaultEnabled: true,
    defaultAreaId: def.areaId || 'growth',
    sharingTier: def.sharingTier,
    requiredPermissions: ['private'],
    settingsSchema: z.object({}),
    defaultSettings: {},
    dashboardQuery: () => ({ filter: { deletedAt: null }, size: 6 }),
    routes: [
      {
        path: `/p/${def.id}`,
        title: def.displayName,
        navLabel: def.displayName.split(' ')[0],
        icon,
        mobilePinnable: true,
        lazyComponent: async () => {
          const { createCustomRoute } = await import('./CustomModuleView');
          return { default: createCustomRoute(def) };
        },
      },
    ],
    dashboardWidgets: [
      {
        widgetId: `${def.id}.widget`,
        title: def.displayName,
        description: def.shortDescription || 'Custom Forge tracker widget',
        supportedSizes: widgetSizes,
        defaultSize: '2x1',
        minRequiredScope: 'view_only',
        lazyComponent: async () => {
          const { createCustomWidget } = await import('./CustomModuleView');
          return { default: createCustomWidget(def) };
        },
      },
    ],
    quickCaptureAction: {
      actionId: def.id,
      label: `Log ${def.displayName}`,
      icon,
      keywords: [def.id, def.displayName.toLowerCase()],
      minRequiredScope: 'contribute',
      lazySheetComponent: async () => {
        const { createCustomCapture } = await import('./CustomModuleView');
        return { default: createCustomCapture(def) };
      },
    },
    analyticsProvider: {
      async getTimeSeries(c, r) {
        if (!readable(c)) return [];
        const rows = await everyItem<Item<ForgeRecordPayload>>(c, def.id);
        const seriesList = [
          {
            seriesId: `${def.id}.entries`,
            pluginId: def.id,
            label: `${def.displayName} entries`,
            unit: 'entries',
            aggregation: 'sum' as const,
            points: await activityPoints(c, def.id, r),
            correlatable: true,
          },
        ];
        if (metricField) {
          const byDay = new Map<string, number>();
          for (const row of rows) {
            const val = Number(row.payload.values?.[metricField.key]);
            if (!Number.isFinite(val)) continue;
            const d = row.payload.date || row.createdAt.slice(0, 10);
            byDay.set(d, (byDay.get(d) ?? 0) + val);
          }
          seriesList.push({
            seriesId: `${def.id}.${metricField.key}`,
            pluginId: def.id,
            label: `${def.displayName} · ${metricField.label}`,
            unit: metricField.unit ?? (metricField.kind === 'scale' ? 'score' : 'units'),
            aggregation: 'sum' as const,
            points: within(byDay, r),
            correlatable: true,
          });
        }
        return seriesList;
      },
      async getKPIs(c, r) {
        const series = await this.getTimeSeries(c, r);
        return series.map((s) => {
          const value = sum(s);
          return {
            id: s.seriesId,
            pluginId: def.id,
            label: s.label,
            value,
            formattedValue: String(Math.round(value * 10) / 10),
          };
        });
      },
      async getWeeklyDigestSummary(c, week) {
        const r = weekRange(week);
        const series = await this.getTimeSeries(c, r);
        const total = Math.round(sum(series[0]));
        return { headline: total ? `${def.displayName} · ${total} logged` : '', highlights: [] };
      },
    },
    goalMetricProvider: {
      async listMetrics(c) {
        if (!readable(c)) return [];
        return [
          { id: `${def.id}.count`, label: `${def.displayName} entries`, unit: 'entries' },
          ...(metricField
            ? [
                {
                  id: `${def.id}.${metricField.key}`,
                  label: `${def.displayName} (${metricField.label})`,
                  unit: metricField.unit ?? 'units',
                },
              ]
            : []),
        ];
      },
      async readMetric(c, metricId, r) {
        if (!readable(c)) return null;
        const rows = await everyItem<Item<ForgeRecordPayload>>(c, def.id);
        const inRange = rows.filter((row) => {
          const d = row.payload.date || row.createdAt.slice(0, 10);
          return d >= r.startDate && d <= r.endDate;
        });
        if (metricId === `${def.id}.count`) return { value: inRange.length, asOf: r.endDate };
        if (metricField && metricId === `${def.id}.${metricField.key}`) {
          const total = inRange.reduce(
            (acc, row) => acc + (Number(row.payload.values?.[metricField.key]) || 0),
            0,
          );
          return { value: Math.round(total), asOf: r.endDate };
        }
        return null;
      },
    },
    timelineProvider: {
      async projectTimeline(c, r): Promise<TimelineEvent[]> {
        if (!readable(c)) return [];
        const rows = await everyItem<Item<ForgeRecordPayload>>(c, def.id);
        const root = rootOf(c);
        return rows
          .filter((row) => {
            const d = row.payload.date || row.createdAt.slice(0, 10);
            return d >= r.startDate && d <= r.endDate;
          })
          .map((row) => ({
            id: `${def.id}:${row.id}`,
            uri: entityUri(root, def.id, 'items', row.id),
            pluginId: def.id,
            date: row.payload.date || row.createdAt.slice(0, 10),
            kind: 'log' as const,
            title: row.payload.title,
            subtitle: def.displayName,
            areaId: row.payload.areaId ?? def.areaId,
            tags: row.payload.tags,
            tone: 'accent' as const,
            routePath: `/p/${def.id}/item/${row.id}`,
          }));
      },
    },
    searchIndexer: {
      async searchLocal(c, q, limit) {
        return (c.index ?? [])
          .filter(
            (i) =>
              i.pluginId === def.id &&
              [i.title, i.subtitle, ...i.tags]
                .join(' ')
                .toLocaleLowerCase()
                .includes(q.toLocaleLowerCase()),
          )
          .slice(0, limit);
      },
    },
    ...adapters(def.id),
    sharingCapabilities: {
      supportsCircleSharing: def.sharingTier === 'circle_and_grant',
      supportedScopes:
        def.sharingTier === 'circle_and_grant'
          ? ['private', 'view_only', 'comment', 'contribute', 'full_edit']
          : ['private'],
      defaultSharedScope: 'private',
      supportsSummaryOnlyView: false,
      supportsItemLevelOverride: def.sharingTier === 'circle_and_grant',
    },
  };
}
