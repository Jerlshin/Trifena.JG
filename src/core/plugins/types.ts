import type { BackupPluginPayload, WidgetSize } from '@shared/schemas/base';
import type { ComponentType } from 'react';
import type { z } from 'zod';

export type PluginCategory =
  | 'productivity'
  | 'wellbeing'
  | 'finance'
  | 'reflection'
  | 'analytics'
  | 'social_shared'
  | 'life'
  | 'custom';

export type PermissionScope =
  'private' | 'summary_only' | 'view_only' | 'comment' | 'contribute' | 'full_edit';

export type SharingTier = 'personal_only' | 'circle_and_grant' | 'circle_only' | 'derived';

export interface SubFeatureFlag {
  key: string;
  label: string;
  description: string;
  defaultEnabled: boolean;
}

export interface TimelineEvent {
  id: string;
  uri: string;
  pluginId: string;
  date: string;
  endDate?: string;
  timeOfDay?: 'morning' | 'afternoon' | 'evening' | 'all_day';
  /** A real time on that day, such as "14:00", and how long it takes. */
  at?: string;
  minutes?: number;
  kind: 'log' | 'milestone' | 'schedule' | 'memory' | 'finance' | 'reflection';
  title: string;
  subtitle?: string;
  areaId?: string;
  tags?: string[];
  tone?: 'accent' | 'positive' | 'warning' | 'shared' | 'neutral';
  routePath: string;
}

export interface PluginTimelineProvider {
  /** With `plans`, only what is planned is wanted. Leaving out what was logged may save reads. */
  projectTimeline(
    context: SpaceContext,
    range: DateRange,
    plans?: boolean,
  ): Promise<TimelineEvent[]>;
}

export interface CaptureCandidate {
  pluginId: string;
  actionId: string;
  confidence: number;
  previewTitle: string;
  previewChips: Array<{ label: string; tone?: 'accent' | 'shared' | 'warning' | 'positive' }>;
  parsedPayload: Record<string, unknown>;
}

/** What a matcher may know. `index` holds the titles of every record, for matching names. */
export interface CaptureContext {
  today: import('@shared/dates/localDate').LocalDateString;
  timezone: string;
  currency: string;
  spaceType: 'personal' | 'circle';
  weekStart: 'monday' | 'sunday';
  index: readonly SearchableItem[];
  /**
   * What this device already holds of a collection in this space, such as `modules/money/items`. It
   * may be a part or nothing, and it is never asked for, so use it for hints and not for totals.
   */
  held?: (collection: string) => readonly import('@shared/schemas/base').BaseDocument[];
  /** Settings of the module that reads the line. A part that is switched off must not answer. */
  settings?: Record<string, unknown>;
}
export type CommitResult =
  | {
      ok: true;
      uri: string;
      /** What was really stored, for the notice: "Lunch · €12.00 · Cash". */
      label: string;
      undo?: () => void;
      /** An address to open instead of a notice, for a line that only looks something up. */
      open?: string;
    }
  | { ok: false; why: string };
/** Reads one line of text for a module. Loaded with the capture sheet, never before. */
export interface Omnibox {
  match(raw: string, ctx: CaptureContext): CaptureCandidate | null;
  commit(ctx: SpaceContext, parsed: Record<string, unknown>): Promise<CommitResult>;
}

/** What one module hands to another. Nothing is written until the person confirms it there. */
export interface HandoffDraft {
  title?: string;
  body?: string;
  day?: string;
  endDay?: string;
  at?: string;
  minutes?: number;
  minorUnits?: number;
  currency?: string;
  tags?: string[];
  links?: import('@core/links/types').Reference[];
  url?: string;
  /** The record it came from. The new one links back to it. */
  from?: import('@core/links/types').Reference;
}

/** A question to every other module. Whoever knows something answers. */
export type FactSubject =
  { tag: string } | { uri: string } | { day: import('@shared/dates/localDate').LocalDateString };
export interface FactQuery {
  about: FactSubject;
  range?: DateRange;
}
export interface Fact {
  id: string;
  pluginId: string;
  label: string;
  formatted: string;
  value?: number;
  minorUnits?: number;
  currency?: string;
  day?: string;
  uri?: string;
}

/** One of a module's own measures, as its `metrics` name it. */
export interface MeasureName {
  plugin: string;
  id: string;
}
/** What someone wants to reach with a measure, evened out over the time they gave themselves. */
export interface Aim {
  id: string;
  label: string;
  perMonth: number;
}

export interface SpaceContext {
  repo?: import('@core/data/documents').Documents;
  index?: SearchableItem[];
  metrics?: Record<string, NormalizedTimeSeriesPoint[]>;
  /** Records already loaded for this space, by plugin. */
  records?: Record<string, import('@shared/schemas/base').BaseDocument[]>;
  /** True when every record of that plugin is loaded, so totals need no further reads. */
  complete?: Record<string, boolean>;
  /**
   * True on a dashboard. Numbers there come from what this device has, from monthly documents and
   * from short lists. Asking for a whole list that is not here yet fails, and the widget says so.
   */
  thrifty?: boolean;
  /** Module-specific settings (including `features` sub-feature toggles). */
  settings?: Record<string, unknown>;
  /** True when Energy-Adaptive Low-Battery Mode is active. */
  lowBattery?: boolean;
  /** User-configured Life Areas. */
  lifeAreas?: import('@shared/schemas/base').LifeArea[];
  timezone?: string;
  currency?: string;
  weekStart?: 'monday' | 'sunday';
  spaceType: 'personal' | 'circle';
  spaceId: string;
  viewerUid: string;
  effectiveScope: PermissionScope;
  readOnly: boolean;
  /** The module this context belongs to. */
  manifest?: TrifenaPluginManifest;
  /**
   * A measure of another module, so numbers outside a page can match the ones on it. Null when that
   * module is off or does not offer the measure any more.
   */
  measure?: (pluginId: string, metricId: string) => Promise<Measure | null>;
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
  /** Useful before anything was written, so it never waits among the quiet rooms. */
  instrument?: boolean;
  /** Opens the day: the first of these stands in the sky over Home, without a frame. */
  sky?: boolean;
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
      draft?: HandoffDraft;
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
  better?: Better;
  scale?: Scale;
  usual?: number;
}
/** Which way is good news, if any. Without it a change is only described. */
export type Better = 'more' | 'less' | 'steady';
/** Values are whole numbers. With 1 or 2, that many of their last digits are decimals. */
export type Scale = 0 | 1 | 2;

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
  better?: Better;
  scale?: Scale;
  /** The person's own median, for a sensible first target. */
  usual?: number;
}
export interface GoalMetricReading {
  /** A whole number, or minor units when the option carries a currency. */
  value: number;
  asOf: string;
}
/** One measure, found and ready to be read for any stretch of days. */
export interface Measure {
  option: GoalMetricOption;
  read(range: DateRange): Promise<GoalMetricReading | null>;
}
/** Lets Goals follow another module's numbers without importing it. */
export interface PluginGoalMetricProvider {
  /** With `only`, one measure is wanted, and a module may leave out what would cost a read for it. */
  listMetrics(context: SpaceContext, only?: string): Promise<GoalMetricOption[]>;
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
  areaId?: string;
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
  /** Checks everything again and writes what can be read. */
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
  | 'heart-handshake'
  | 'calendar'
  | 'activity'
  | 'users'
  | 'plane'
  | 'home'
  | 'library'
  | 'scale'
  | 'utensils'
  | 'layers';

export interface FeedQuery {
  filter: import('@core/data/documents').Filter;
  size: number;
  order?: import('@core/data/documents').Order;
  /**
   * With an order: how many records that have no place in it may fill up a list that came back short.
   * They come in no order at all, so half of `size` is enough. 0 when only the ordered ones matter.
   */
  rest?: number;
}

/** What a tip may know about whoever asks. */
export interface GuideView {
  /** Their own space, a circle, or what somebody else opened to them. */
  where: 'mine' | 'circle' | 'shared';
  /** The name of the circle, or of the person whose space it is. */
  name: string;
  role: 'viewer' | 'editor' | 'admin' | 'owner';
  /** What they may do in this room. */
  scope: PermissionScope;
  /** A finger, so there is no key to press. */
  touch: boolean;
  /** Whether a part of the module is switched on. */
  on: (feature: string) => boolean;
}
export type GuideWords = string | ((view: GuideView) => string);
/** One tip. It opens only when somebody asks, so it can say things plainly and then stop. */
export interface GuideTopic {
  /** What this is, in a sentence or two. */
  what: GuideWords;
  /** Why it is here. */
  why?: GuideWords;
  /** How to use it well. A line may start with the name of what it is about. No words, no line. */
  well?: readonly (GuideWords | readonly [name: string, words: GuideWords])[];
  /** Who can see it. Left out, the pane says it for the room. */
  seen?: GuideWords;
}
export type Guide = Readonly<Record<string, GuideTopic>>;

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
  /** For a module without records of its own to load: a size of 0. Others load every record. */
  fullQuery?: (day: string) => FeedQuery;
  /** Opening this module does not need other modules' records for links. */
  standalone?: boolean;
  /** Has no records of its own to share. Visible wherever another module is. */
  derived?: boolean;
  /** Granular sub-features toggleable inside this module without turning the whole module off. */
  subFeatures?: readonly SubFeatureFlag[];
  /** Default Life Area affinity for balance radar & area lenses. */
  defaultAreaId?: string;
  /** Capability tier enforced in generalized Firestore rules. */
  sharingTier?: SharingTier;
  /** Reads one line of text for this module. Loads with the capture sheet. */
  omnibox?: () => Promise<Omnibox>;
  /**
   * The next day this record wants to be seen, or undefined. Works from the record and today's date,
   * and is stored with it so a dashboard can ask for the few that come first.
   */
  soon?: (payload: never, today: string) => string | undefined;
  /** True only when a record was just finished. */
  finished?: (before: never, after: never) => boolean;
  /** Finer events than created and finished, such as `book.finished`. */
  happened?: (before: never, after: never) => string[];
  /** Fields someone may change on another person's record in a circle. Matches the rules (R-3). */
  helps?: (payload: never, uid: string) => readonly string[];
  /** Draft fields its capture sheet can take over from another module. */
  accepts?: readonly (keyof HandoffDraft)[];
  factsProvider?: {
    facts(context: SpaceContext, query: FactQuery): Promise<Fact[]>;
    /** Asked by a chart that may draw a line for it. Goals is the one that knows. */
    aims?(context: SpaceContext, measure: MeasureName): Promise<Aim[]>;
  };
  /** Projects dated events onto The River & Rhythm calendar without cross-plugin imports. */
  timelineProvider?: PluginTimelineProvider;
  /** The timeline only holds what was logged, so a page of plans does not ask and saves the reads. */
  onlyLogs?: boolean;
  /** Optional redacted slice for opt-in client BYOK reflection. */
  redactedContextProvider?: (
    context: SpaceContext,
    range: DateRange,
  ) => Promise<Record<string, unknown>>;
  commands?: () => Promise<{ default: ComponentType<{ close: () => void; query: string }> }>;
  /** The words of its tips, by name. They load once somebody asks, and never for a module that is off. */
  guide?: () => Promise<{ default: Guide }>;
  quickCaptureAction?: QuickCaptureAction;
  analyticsProvider?: PluginAnalyticsProvider;
  goalMetricProvider?: PluginGoalMetricProvider;
  searchIndexer?: PluginSearchIndexer;
  exportAdapter: PluginExportAdapter;
  importAdapter: PluginImportAdapter;
  migrationHooks: PluginMigrationHook[];
  sharingCapabilities: SharingCapabilities;
}
