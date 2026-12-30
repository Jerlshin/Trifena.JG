import { change, collect, type Documents } from '@core/data/documents';
import { addDaysLocalDate, assertLocalDate, shiftMonth } from '@shared/dates/localDate';
import type { BackupPluginPayload, BaseDocument, PluginRecord } from '@shared/schemas/base';
import { z } from 'zod';
import type {
  DashboardWidgetDefinition,
  DateRange,
  GoalMetricOption,
  GoalMetricReading,
  NormalizedKPI,
  NormalizedTimeSeries,
  NormalizedTimeSeriesPoint,
  PluginExportAdapter,
  PluginImportAdapter,
  SpaceContext,
  TrifenaPluginManifest,
} from './types';
export const contentFields = {
  title: z.string(),
  tags: z.array(z.string()),
  links: z.array(
    z.object({
      targetId: z.string(),
      targetPlugin: z.string(),
      label: z.string(),
      uri: z.string().optional(),
      relation: z.string().optional(),
      snippet: z.string().optional(),
    }),
  ),
  activity: z.record(z.number().finite()),
  areaId: z.string().optional(),
};
export function rootOf(c: SpaceContext) {
  return (c.spaceType === 'circle' ? 'circles/' : 'users/') + c.spaceId;
}
export type Collections = Record<string, string>;
/** Personal collections a module owns besides its items. Backups and restores follow this list. */
export const extraCollections: Record<string, string[]> = {
  habits: ['habitLogs', 'habitRollups'],
  notes: ['capsules'],
  journal: ['journalRollups'],
  body: ['bodyRollups'],
  people: ['peopleRollups'],
  home: ['homeRollups'],
};

/** Helper to read a module's sub-feature flag cleanly from SpaceContext.settings. */
export function featureEnabled(
  settings: Record<string, unknown> | undefined,
  key: string,
  defaultValue = true,
): boolean {
  const features = settings?.features;
  if (features && typeof features === 'object' && key in features) {
    return Boolean((features as Record<string, unknown>)[key]);
  }
  return defaultValue;
}
/** Collections whose documents are written once. A restore adds missing ones and changes none. */
const written = new Set(['capsules']);
export function buckets(c: SpaceContext, p: string): Collections {
  const root = rootOf(c);
  const extra = c.spaceType === 'personal' ? (extraCollections[p] ?? []) : [];
  return {
    items: `${root}/modules/${p}/items`,
    ...Object.fromEntries(extra.map((name) => [name, `${root}/${name}`])),
  };
}
export function pack(
  pluginId: string,
  entityType: string,
  raw: Record<string, unknown>,
): PluginRecord {
  const {
    id,
    schemaVersion,
    createdAt,
    updatedAt,
    deletedAt,
    deletedBy,
    purgeAfter,
    revision,
    ...payload
  } = raw as PluginRecord;
  return {
    id,
    schemaVersion,
    createdAt,
    updatedAt,
    deletedAt,
    deletedBy,
    purgeAfter,
    revision,
    pluginId,
    entityType,
    payload,
  };
}
export function unpack(rec: PluginRecord) {
  const { pluginId: _, entityType: __, payload, ...meta } = rec;
  return { ...payload, ...meta };
}
export function repository(c: SpaceContext): Documents {
  if (!c.repo) throw Error('Missing data store');
  return c.repo;
}
export function adapters(id: string): {
  exportAdapter: PluginExportAdapter;
  importAdapter: PluginImportAdapter;
  migrationHooks: TrifenaPluginManifest['migrationHooks'];
} {
  async function transfer(
    c: SpaceContext,
    payload: BackupPluginPayload,
    mode: string,
    apply: boolean,
  ) {
    const repo = repository(c);
    let toInsert = 0,
      toUpdate = 0,
      toSkip = 0;
    for (const [kind, path] of Object.entries(buckets(c, id))) {
      const records = payload.records[kind] ?? [];
      if (!records.length) continue;
      const existing = new Map((await collect(repo, path)).map((d) => [d.id, d]));
      for (const rec of records) {
        const old = existing.get(rec.id);
        if (
          old &&
          (written.has(kind) ||
            mode === 'skip_existing' ||
            (mode === 'merge_newer' && old.updatedAt >= rec.updatedAt))
        ) {
          toSkip++;
          continue;
        }
        if (old) toUpdate++;
        else toInsert++;
        if (apply) {
          const doc = unpack(rec);
          if (old && kind === 'items') doc.revision = old.revision + 1;
          await repo.write([change(path, doc, old?.revision ?? 0)]);
        }
      }
    }
    return { toInsert, toUpdate, toSkip, warnings: [] };
  }
  return {
    exportAdapter: {
      async exportJson(c: SpaceContext) {
        const records: BackupPluginPayload['records'] = {};
        for (const [kind, path] of Object.entries(buckets(c, id)))
          records[kind] = (await collect(repository(c), path)).map((d) => pack(id, kind, d));
        return { pluginId: id, schemaVersion: 1, exportedAt: new Date().toISOString(), records };
      },
    },
    importAdapter: {
      dryRunImport: (c: SpaceContext, payload: BackupPluginPayload, mode: string) =>
        transfer(c, payload, mode, false),
      async commitImport(c: SpaceContext, payload: BackupPluginPayload, mode: string) {
        const r = await transfer(c, payload, mode, true);
        return { imported: r.toInsert + r.toUpdate, skipped: r.toSkip };
      },
    },
    migrationHooks: [
      {
        fromVersion: 0,
        toVersion: 1,
        migrateDocument: (_: string, d: Record<string, unknown>) => ({ ...d, schemaVersion: 1 }),
      },
    ],
  };
}
const cache = new Map<string, { at: number; rows: Promise<BaseDocument[]> }>();
/** Every live record of a module. Uses what is already loaded, otherwise pages once per five minutes. */
export async function everyItem<T extends BaseDocument>(c: SpaceContext, id: string): Promise<T[]> {
  const loaded = c.records?.[id];
  if (loaded && c.complete?.[id]) return loaded.filter((d) => !d.deletedAt) as T[];
  const path = `${rootOf(c)}/modules/${id}/items`;
  const key = `${c.viewerUid} ${path}`;
  const known = cache.get(key);
  if (known && Date.now() - known.at < 300_000) return (await known.rows) as T[];
  const rows = collect(repository(c), path).then((docs) => docs.filter((d) => !d.deletedAt));
  cache.set(key, { at: Date.now(), rows });
  rows.catch(() => cache.delete(key));
  return (await rows) as T[];
}
const recent = new Map<string, { at: number; doc: Promise<BaseDocument | null> }>();
/** One read serves every number on a page that needs the same monthly document. */
export function readOnce<T extends BaseDocument>(c: SpaceContext, path: string) {
  const key = `${c.viewerUid} ${path}`;
  const known = recent.get(key);
  if (known && Date.now() - known.at < 10_000) return known.doc as Promise<T | null>;
  const doc = repository(c).read<T>(path);
  recent.set(key, { at: Date.now(), doc });
  doc.catch(() => recent.delete(key));
  return doc;
}
/** Called after a save, so totals never lag behind what someone just did. */
export function forget() {
  cache.clear();
  recent.clear();
}
/** Calendar months touched by a range. Five years is the most any single question may read. */
export function monthsIn(r: DateRange) {
  const months: string[] = [];
  for (let m = r.startDate.slice(0, 7); m <= r.endDate.slice(0, 7); m = shiftMonth(m, 1)) {
    if (months.length === 60) throw new RangeError('Choose a range of at most five years.');
    months.push(m);
  }
  return months;
}
export function readable(c: SpaceContext) {
  return c.effectiveScope !== 'private' && c.effectiveScope !== 'summary_only';
}
export function within(points: Map<string, number>, r: DateRange): NormalizedTimeSeriesPoint[] {
  return [...points]
    .filter(([date]) => date >= r.startDate && date <= r.endDate)
    .sort(([a], [b]) => (a < b ? -1 : 1))
    .map(([date, value]) => ({ date, value }));
}
export async function activityPoints(c: SpaceContext, id: string, r: DateRange) {
  const totals = new Map<string, number>();
  const rows = await everyItem<BaseDocument & { payload?: { activity?: Record<string, number> } }>(
    c,
    id,
  );
  for (const row of rows)
    for (const [date, value] of Object.entries(row.payload?.activity ?? {}))
      totals.set(date, (totals.get(date) ?? 0) + value);
  return within(totals, r);
}

/** A module's numbers, loaded only when something asks for them. */
export interface Insights {
  series(c: SpaceContext, r: DateRange): Promise<NormalizedTimeSeries[]>;
  kpis?(c: SpaceContext, r: DateRange, series: NormalizedTimeSeries[]): Promise<NormalizedKPI[]>;
  digest?(
    c: SpaceContext,
    r: DateRange,
    series: NormalizedTimeSeries[],
  ): Promise<{ headline: string; highlights: string[] }>;
  metrics?(c: SpaceContext): Promise<GoalMetricOption[]>;
  readMetric?(c: SpaceContext, id: string, r: DateRange): Promise<GoalMetricReading | null>;
  timeline?(c: SpaceContext, r: DateRange): Promise<import('./types').TimelineEvent[]>;
  exportCsv?: PluginExportAdapter['exportCsv'];
}
type Loader<T> = () => Promise<T>;
export interface Views {
  route: TrifenaPluginManifest['routes'][number]['lazyComponent'];
  widget: DashboardWidgetDefinition['lazyComponent'];
  widgets?: Omit<DashboardWidgetDefinition, 'supportedSizes' | 'minRequiredScope'>[];
  capture?: NonNullable<TrifenaPluginManifest['quickCaptureAction']>['lazySheetComponent'];
  label?: string;
  insights?: Loader<Insights>;
}
export function sum(series: NormalizedTimeSeries | undefined) {
  return (series?.points ?? []).reduce((total, p) => total + p.value, 0);
}
/** One number for a stretch of days: counts add up, while hours of sleep or a mood are averaged. */
export function overall(series: NormalizedTimeSeries | undefined) {
  const all = sum(series);
  return series?.aggregation === 'avg' ? all / Math.max(1, series.points.length) : all;
}
export function live(spec: TrifenaPluginManifest, views: Views): TrifenaPluginManifest {
  const { id } = spec;
  const { insights } = views;
  const goalMetricProvider: TrifenaPluginManifest['goalMetricProvider'] = insights && {
    async listMetrics(c) {
      return readable(c) ? ((await (await insights()).metrics?.(c)) ?? []) : [];
    },
    async readMetric(c, metric, r) {
      return readable(c) ? ((await (await insights()).readMetric?.(c, metric, r)) ?? null) : null;
    },
  };
  return {
    ...spec,
    ...adapters(id),
    exportAdapter: {
      ...(spec.exportAdapter ?? adapters(id).exportAdapter),
      exportCsv: async (c) => (await (await insights?.())?.exportCsv?.(c)) ?? [],
    },
    ...(spec.importAdapter ? { importAdapter: spec.importAdapter } : {}),
    version: '1.0.0',
    routes: spec.routes.map((r) => ({ ...r, lazyComponent: views.route })),
    dashboardWidgets: [
      ...spec.dashboardWidgets.map((w) => ({ ...w, lazyComponent: views.widget })),
      ...(views.widgets ?? []).map((w) => ({
        ...w,
        supportedSizes: widgetSizes,
        minRequiredScope: 'view_only' as const,
      })),
    ],
    quickCaptureAction: views.capture && {
      actionId: id,
      label: views.label ?? spec.displayName,
      icon: spec.icon,
      keywords: [id],
      minRequiredScope: 'contribute',
      lazySheetComponent: views.capture,
    },
    goalMetricProvider,
    timelineProvider: insights && {
      async projectTimeline(c, r) {
        if (!readable(c)) return [];
        const source = await insights();
        return (await source.timeline?.(c, r)) ?? [];
      },
    },
    analyticsProvider: insights && {
      async getTimeSeries(c, r) {
        return readable(c) ? (await insights()).series(c, r) : [];
      },
      async getKPIs(c, r) {
        if (!readable(c)) return [];
        const source = await insights();
        const series = await source.series(c, r);
        if (source.kpis) return source.kpis(c, r, series);
        return series.map((s) => {
          const value = overall(s);
          return {
            id: s.seriesId,
            pluginId: id,
            label: s.label,
            value,
            formattedValue: value.toLocaleString(undefined, { maximumFractionDigits: 1 }),
          };
        });
      },
      async getWeeklyDigestSummary(c, week) {
        const r = weekRange(week);
        if (!readable(c)) return { headline: '', highlights: [] };
        const source = await insights();
        const series = await source.series(c, r);
        if (source.digest) return source.digest(c, r, series);
        const total = Math.round(overall(series[0]) * 10) / 10;
        return {
          headline: total ? `${series[0]?.label} · ${total}` : '',
          highlights: [],
        };
      },
    },
    searchIndexer: {
      async searchLocal(c, q, limit) {
        return (c.index ?? [])
          .filter(
            (i) =>
              i.pluginId === id &&
              [i.title, i.subtitle, ...i.tags]
                .join(' ')
                .toLocaleLowerCase()
                .includes(q.toLocaleLowerCase()),
          )
          .slice(0, limit);
      },
    },
  };
}
export const widgetSizes: DashboardWidgetDefinition['supportedSizes'] = [
  '1x1',
  '2x1',
  '2x2',
  '4x1',
  '4x2',
];
export function weekRange(week: string): DateRange {
  return { startDate: week, endDate: addDaysLocalDate(assertLocalDate(week), 6) };
}
