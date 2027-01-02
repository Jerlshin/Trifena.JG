import { logged } from '@core/connections/model';
import { change, collect, type Documents, marksOf } from '@core/data/documents';
import { addDaysLocalDate, assertLocalDate, shiftMonth } from '@shared/dates/localDate';
import type { BackupPluginPayload, BaseDocument, PluginRecord } from '@shared/schemas/base';
import { z } from 'zod';
import type {
  Aim,
  DashboardWidgetDefinition,
  DateRange,
  Fact,
  FactQuery,
  GoalMetricOption,
  GoalMetricReading,
  Measure,
  MeasureName,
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
  /** The next day this record wants to be seen. Filled in on every save from the module's `soon`. */
  soon: z.string().optional(),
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
  money: ['netWorthRollups'],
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
    ...(logged.includes(p) ? { logs: `${root}/modules/${p}/logs` } : {}),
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
    // The server stamps a restored record itself.
    syncedAt: _,
    ...payload
  } = raw as PluginRecord & BaseDocument;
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
/** The marks of a document here and in a backup together. The same object when nothing is new. */
function combined(old: BaseDocument, saved: BaseDocument, mode: string) {
  const here = marksOf(old);
  const there = marksOf(saved);
  const prefers = mode === 'replace' || (mode === 'merge_newer' && saved.updatedAt > old.updatedAt);
  const next = prefers ? { ...here, ...there } : { ...there, ...here };
  const same = Object.entries(next).every(
    ([key, mark]) => key in here && JSON.stringify(mark) === JSON.stringify(here[key]),
  );
  return same ? here : next;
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
        const both = old && 'marks' in rec.payload ? combined(old, unpack(rec), mode) : undefined;
        if (old && both) {
          // A month holds many days. The ones missing here come back even when the month exists.
          if (both === marksOf(old)) toSkip++;
          else {
            toUpdate++;
            const next = { ...unpack(rec), marks: both, revision: old.revision + 1 };
            if (apply) await repo.write([change(path, next, old.revision)]);
          }
          continue;
        }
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
/** Totals over weeks or years may rest on an answer this old. What someone just did is always in it. */
const recent = 300_000;
/** A list this device does not have in full yet. It arrives when the module opens, or on its own. */
export class NotHereYet extends Error {}
/** Every live record of a module. Free while this device follows it, and one read otherwise. */
export async function everyItem<T extends BaseDocument>(c: SpaceContext, id: string): Promise<T[]> {
  const loaded = c.records?.[id];
  if (loaded && c.complete?.[id]) return loaded.filter((d) => !d.deletedAt) as T[];
  const repo = repository(c);
  const path = `${rootOf(c)}/modules/${id}/items`;
  const own = c.spaceType === 'circle' || c.spaceId === c.viewerUid;
  const all = Reflect.get(repo, 'all') as ((path: string) => Promise<T[]>) | undefined;
  const holds = Reflect.get(repo, 'holds') as ((path: string) => boolean) | undefined;
  if (c.thrifty && holds && !(own && holds.call(repo, path))) {
    // A dashboard's own question that came back full proves the list is long. Otherwise one count
    // tells, so that someone with three habits, or none, is not told they are still to be counted.
    const asked = c.manifest?.dashboardQuery?.('')?.size || 1;
    const short = Reflect.get(repo, 'isShort') as ((path: string) => Promise<boolean>) | undefined;
    if (!own || (loaded?.length ?? 0) >= asked || !(await short?.call(repo, path)))
      throw new NotHereYet('This list has not fully arrived on this device yet.');
  }
  const rows =
    all && own
      ? await all.call(repo, path)
      : await collect<T>(repo, path, own ? {} : { shared: true }, recent);
  return rows.filter((d) => !d.deletedAt);
}
/** One read serves every number on a page that needs the same monthly document. */
export function readOnce<T extends BaseDocument>(c: SpaceContext, path: string) {
  return repository(c).read<T>(path, recent);
}
/**
 * Calendar months touched by a range, up to the one it is now. They hold what happened, so a later
 * one is empty and asking for it costs a read. Five years is the most any question may read.
 */
export function monthsIn(r: DateRange) {
  const months: string[] = [];
  // The day furthest ahead anywhere on Earth, so nobody's own today is ever left out.
  const now = new Date(Date.now() + 14 * 3_600_000).toISOString().slice(0, 7);
  const end = r.endDate.slice(0, 7);
  for (let m = r.startDate.slice(0, 7); m <= end && m <= now; m = shiftMonth(m, 1)) {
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
/** Finds a measure by its name. One that is not offered any more is not read, whatever it would say. */
export async function measureOf(
  manifest: TrifenaPluginManifest | undefined,
  c: SpaceContext,
  id: string,
): Promise<Measure | null> {
  const provider = manifest?.goalMetricProvider;
  const option = (await provider?.listMetrics(c, id))?.find((o) => o.id === id);
  return provider && option ? { option, read: (r) => provider.readMetric(c, id, r) } : null;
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
  metrics?(c: SpaceContext, only?: string): Promise<GoalMetricOption[]>;
  readMetric?(c: SpaceContext, id: string, r: DateRange): Promise<GoalMetricReading | null>;
  timeline?(
    c: SpaceContext,
    r: DateRange,
    plans?: boolean,
  ): Promise<import('./types').TimelineEvent[]>;
  facts?(c: SpaceContext, query: FactQuery): Promise<Fact[]>;
  aims?(c: SpaceContext, measure: MeasureName): Promise<Aim[]>;
  exportCsv?: PluginExportAdapter['exportCsv'];
}
type Loader<T> = () => Promise<T>;
export interface Views {
  route: TrifenaPluginManifest['routes'][number]['lazyComponent'];
  widget: DashboardWidgetDefinition['lazyComponent'];
  widgets?: Omit<DashboardWidgetDefinition, 'supportedSizes' | 'minRequiredScope'>[];
  capture?: NonNullable<TrifenaPluginManifest['quickCaptureAction']>['lazySheetComponent'];
  label?: string;
  omnibox?: TrifenaPluginManifest['omnibox'];
  guide?: TrifenaPluginManifest['guide'];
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
    async listMetrics(c, only) {
      return readable(c) ? ((await (await insights()).metrics?.(c, only)) ?? []) : [];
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
    omnibox: views.omnibox,
    guide: views.guide,
    goalMetricProvider,
    factsProvider: insights && {
      async facts(c, query) {
        // What someone keeps to themselves never answers in a shared space.
        if (!readable(c)) return [];
        return (await (await insights()).facts?.(c, query)) ?? [];
      },
      async aims(c, measure) {
        return readable(c) ? ((await (await insights()).aims?.(c, measure)) ?? []) : [];
      },
    },
    timelineProvider: insights && {
      async projectTimeline(c, r, plans) {
        if (!readable(c)) return [];
        const source = await insights();
        return (await source.timeline?.(c, r, plans)) ?? [];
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
