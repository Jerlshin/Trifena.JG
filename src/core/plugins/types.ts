import type { BackupPluginPayload, WidgetSize } from '@shared/schemas/base';
import type { ComponentType } from 'react';
import type { z } from 'zod';

export type PluginCategory =
  'productivity' | 'wellbeing' | 'finance' | 'reflection' | 'analytics' | 'social_shared';

export type PermissionScope =
  'private' | 'summary_only' | 'view_only' | 'comment' | 'contribute' | 'full_edit';

export interface SpaceContext {
  repo?: import('@core/data/documents').Documents;
  index?: SearchableItem[];
  metrics?: Record<string, NormalizedTimeSeriesPoint[]>;
  /** Records already loaded for this space, by plugin. */
  records?: Record<string, import('@shared/schemas/base').BaseDocument[]>;
  /** True when every record of that plugin is loaded, so totals need no further reads. */
  complete?: Record<string, boolean>;
  timezone?: string;
  currency?: string;
  spaceType: 'personal' | 'circle';
  spaceId: string;
  viewerUid: string;
  effectiveScope: PermissionScope;
  readOnly: boolean;
}

export interface PluginRouteDefinition {
  path: string;
  title: string;
  navLabel?: string;
  icon: PluginIconName;
  lazyComponent: () => Promise<{ default: ComponentType<{ context: SpaceContext }> }>;
  mobilePinnable?: boolean;
}

export interface DashboardWidgetDefinition<TConfig = Record<string, unknown>> {
  widgetId: string;
  title: string;
  description: string;
  supportedSizes: WidgetSize[];
  defaultSize: WidgetSize;
  minRequiredScope: PermissionScope;
  configSchema?: z.ZodType<TConfig>;
  lazyComponent: () => Promise<{
    default: ComponentType<{
      context: SpaceContext;
      size: WidgetSize;
      config: TConfig;
    }>;
  }>;
}

export interface QuickCaptureAction {
  actionId: string;
  label: string;
  shortcutHint?: string;
  icon: PluginIconName;
  keywords: string[];
  minRequiredScope: PermissionScope;
  lazySheetComponent: () => Promise<{
    default: ComponentType<{
      context: SpaceContext;
      onComplete: () => void;
      onCancel: () => void;
    }>;
  }>;
}

export interface NormalizedKPI {
  id: string;
  pluginId: string;
  label: string;
  value: number;
  formattedValue: string;
  unit?: string;
  deltaPercent?: number;
  trendDirection?: 'up_good' | 'down_good' | 'neutral';
  sparkline?: number[];
}

export interface NormalizedTimeSeriesPoint {
  date: string;
  value: number;
  label?: string;
  metadata?: Record<string, string | number>;
}

export interface NormalizedTimeSeries {
  seriesId: string;
  pluginId: string;
  label: string;
  unit: string;
  /** Set when values are integer minor units of this currency. */
  currency?: string;
  /** Days without a point count as zero for `sum`, and as unknown for everything else. */
  aggregation: 'sum' | 'avg' | 'rate' | 'last';
  points: NormalizedTimeSeriesPoint[];
  correlatable: boolean;
}

export interface DateRange {
  startDate: string;
  endDate: string;
}

export interface PluginAnalyticsProvider {
  getKPIs(context: SpaceContext, range: DateRange): Promise<NormalizedKPI[]>;
  getTimeSeries(context: SpaceContext, range: DateRange): Promise<NormalizedTimeSeries[]>;
  getWeeklyDigestSummary?(
    context: SpaceContext,
    weekIso: string,
  ): Promise<{ headline: string; highlights: string[] }>;
}

export interface GoalMetricOption {
  id: string;
  label: string;
  unit: string;
  currency?: string;
}
export interface GoalMetricReading {
  /** A whole number, or minor units when the option carries a currency. */
  value: number;
  asOf: string;
}
/** Lets Goals follow another module's numbers without importing it. */
export interface PluginGoalMetricProvider {
  listMetrics(context: SpaceContext): Promise<GoalMetricOption[]>;
  readMetric(
    context: SpaceContext,
    metricId: string,
    range: DateRange,
  ): Promise<GoalMetricReading | null>;
}

export interface SearchableItem {
  links?: import('@core/links/types').Reference[];
  id: string;
  pluginId: string;
  entityType: string;
  title: string;
  subtitle?: string;
  tags: string[];
  routePath: string;
  updatedAt: string;
}

export interface PluginSearchIndexer {
  searchLocal(context: SpaceContext, query: string, limit: number): Promise<SearchableItem[]>;
}

export interface ImportDryRunResult {
  toInsert: number;
  toUpdate: number;
  toSkip: number;
  warnings: string[];
}

export interface PluginExportAdapter {
  exportJson(context: SpaceContext): Promise<BackupPluginPayload>;
  exportCsv?(context: SpaceContext): Promise<Array<{ filename: string; csvContent: string }>>;
}

export interface PluginImportAdapter {
  dryRunImport(
    context: SpaceContext,
    payload: BackupPluginPayload,
    mode: 'skip_existing' | 'merge_newer' | 'replace',
  ): Promise<ImportDryRunResult>;
  commitImport(
    context: SpaceContext,
    payload: BackupPluginPayload,
    mode: 'skip_existing' | 'merge_newer' | 'replace',
  ): Promise<{ imported: number; skipped: number }>;
}

export interface PluginMigrationHook {
  fromVersion: number;
  toVersion: number;
  migrateDocument(entityType: string, rawDoc: Record<string, unknown>): Record<string, unknown>;
}

export interface SharingCapabilities {
  supportsCircleSharing: boolean;
  supportedScopes: PermissionScope[];
  defaultSharedScope: PermissionScope;
  supportsSummaryOnlyView: boolean;
  supportsItemLevelOverride: boolean;
}

export type PluginIconName =
  | 'flame'
  | 'check-square'
  | 'book-open'
  | 'wallet'
  | 'sparkles'
  | 'bar-chart-3'
  | 'target'
  | 'heart-handshake';

export interface FeedQuery {
  filter: import('@core/data/documents').Filter;
  size: number;
}

export interface TrifenaPluginManifest<TSettings = Record<string, unknown>> {
  id: string;
  version: string;
  schemaVersion: number;
  highlights: string[];
  displayName: string;
  shortDescription: string;
  category: PluginCategory;
  icon: PluginIconName;
  defaultEnabled: boolean;
  requiredPermissions: PermissionScope[];
  settingsSchema: z.ZodType<TSettings>;
  defaultSettings: TSettings;
  routes: PluginRouteDefinition[];
  dashboardWidgets: DashboardWidgetDefinition[];
  payloadSchema?: z.ZodType;
  /** What the dashboard needs. A size of 0 loads nothing until the module opens. */
  dashboardQuery?: (day: string) => FeedQuery;
  /** Replaces the default unfiltered pages when a module keeps a long, dated history. */
  fullQuery?: (day: string) => FeedQuery;
  /** Opening this module does not need other modules' records for links. */
  standalone?: boolean;
  /** Has no records of its own to share. Visible wherever another module is. */
  derived?: boolean;
  commands?: () => Promise<{ default: ComponentType<{ close: () => void; query: string }> }>;
  quickCaptureAction?: QuickCaptureAction;
  analyticsProvider?: PluginAnalyticsProvider;
  goalMetricProvider?: PluginGoalMetricProvider;
  searchIndexer?: PluginSearchIndexer;
  exportAdapter: PluginExportAdapter;
  importAdapter: PluginImportAdapter;
  migrationHooks: PluginMigrationHook[];
  sharingCapabilities: SharingCapabilities;
}
