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

export interface TrifenaPluginManifest<TSettings = Record<string, unknown>> {
  id: string;
  version: string;
  schemaVersion: number;
  deliveryPhase: 1 | 2 | 3 | 4;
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
  dashboardQuery?: (day: string) => { filter: import('@core/data/documents').Filter; size: number };
  commands?: () => Promise<{ default: ComponentType<{ close: () => void; query: string }> }>;
  quickCaptureAction?: QuickCaptureAction;
  analyticsProvider?: PluginAnalyticsProvider;
  searchIndexer?: PluginSearchIndexer;
  exportAdapter: PluginExportAdapter;
  importAdapter: PluginImportAdapter;
  migrationHooks: PluginMigrationHook[];
  sharingCapabilities: SharingCapabilities;
}
