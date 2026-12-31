import { InMemoryDataStore } from '@adapters/memory/memoryDataStore';
import { buildRedactedSummary } from '@core/ai/byok';
import { DEFAULT_AUTOMATION_RECIPES, evaluateAutomations } from '@core/automations/engine';
import {
  commitImportPersonalBackup,
  dryRunImportPersonalBackup,
  exportPersonalBackupJson,
} from '@core/backup/backupService';
import {
  buildMarkdownVaultFiles,
  buildPrintableLifeBookHtml,
  buildZipArchive,
} from '@core/backup/sovereignExport';
import { loadReaders, scoreOmnibox } from '@core/capture/omnibox';
import { change } from '@core/data/documents';
import { makeItem } from '@core/data/items';
import { loadOrBootstrapWorkspace } from '@core/data/useWorkspace';
import { createCustomPluginManifest, FORGE_TEMPLATES, sanitizeForgeId } from '@core/forge/runtime';
import { createDefaultPluginRegistry, syncCustomModules } from '@core/plugins/catalog';
import {
  BUILTIN_SCENE_TEMPLATES,
  buildSceneFromTemplate,
  resolveActiveLayouts,
} from '@core/scenes/scenes';
import { effectiveGoal, scheduled } from '@plugins/habits/engine';
import { freshnessScore } from '@plugins/home/Home';
import { annualBillCost, byTag } from '@plugins/money/engine';
import { warmthRatio } from '@plugins/people/People';
import { exportEvents, readFile } from '@plugins/rhythm/calendar';
import { fresh, mask, reviewed } from '@plugins/scripture/recall';
import { parse } from '@plugins/tasks/engine';
import { assertLocalDate } from '@shared/dates/localDate';
import { REFERENCE_EUR_RATES_MICROS, sameCurrency, withinReferenceBands } from '@shared/money/fx';
import { describe, expect, it, vi } from 'vitest';

describe('Trifena v2.0 Core Integration Fabric & Tier 1/2/Forge Engines', () => {
  it('fixes Habits Weekdays schedule and applies Low-Battery MVH scaling cleanly', () => {
    const habit = {
      title: 'Read',
      mode: 'Target' as const,
      goal: 30,
      minGoal: 5,
      unit: 'min',
      steps: [],
      start: '2026-01-01' as const,
      anchor: 'Morning',
      area: '',
      cue: '',
      schedule: 'Weekdays' as const,
      days: [0, 6], // Deliberately weekend-only days array — Weekdays MUST still enforce Mon–Fri!
      interval: 1,
      state: 'Active' as const,
      summary: false,
    };
    // 2026-12-26 is Saturday, 2026-12-28 is Monday
    expect(scheduled(habit, '2026-12-26')).toBe(false);
    expect(scheduled(habit, '2026-12-28')).toBe(true);
    expect(effectiveGoal(habit, false)).toBe(30);
    expect(effectiveGoal(habit, true)).toBe(5);
  });

  it('parses rich natural-language Tasks shorthand (weekdays, relative days, repeat, duration, area)', () => {
    const res = parse('Book dentist next fri 30m every month !high #health ~health', '2026-12-30');
    expect(res.title).toBe('Book dentist');
    expect(res.priority).toBe('high');
    expect(res.repeat).toBe('Monthly');
    expect(res.estimateMins).toBe(30);
    expect(res.tags).toContain('health');
    expect(res.areaId).toBe('health');
    expect(res.due).toBe('2027-01-08');

    const in3 = parse('Water plants in 3d', '2026-12-30');
    expect(in3.due).toBe('2027-01-02');
  });

  it('routes a line to the right module and never drops one', async () => {
    const all = await loadReaders(createDefaultPluginRegistry().getAll());
    const ctx = {
      today: assertLocalDate('2026-12-30'),
      timezone: 'Europe/Berlin',
      currency: 'EUR',
      spaceType: 'personal',
      weekStart: 'monday',
      index: [],
    } as const;
    const expense = scoreOmnibox('spent 18.50 EUR coffee #kyoto', all, ctx);
    expect(expense[0]?.pluginId).toBe('money');

    const sleep = scoreOmnibox('slept 7.5h', all, ctx);
    expect(sleep[0]?.pluginId).toBe('body');

    const book = scoreOmnibox('read Designing Data-Intensive Applications', all, ctx);
    expect(book[0]?.pluginId).toBe('library');

    // Nothing recognises these, so a day makes a task and everything else a note.
    expect(scoreOmnibox('umbrella on friday', all, ctx)[0]?.pluginId).toBe('tasks');
    expect(scoreOmnibox('constructor', all, ctx)[0]?.pluginId).toBe('notes');
    const broken = {
      plugin: { id: 'x', displayName: 'X' },
      omnibox: {
        match: () => {
          throw Error();
        },
        commit: vi.fn(),
      },
    };
    expect(scoreOmnibox('slept 7.5h', [broken, ...all], ctx)[0]?.pluginId).toBe('body');

    // A module hears its own settings, and nobody else's.
    const heard: unknown[] = [];
    const listening = ['x', 'y'].map((id) => ({
      plugin: { id, displayName: id },
      omnibox: {
        match: (_: string, c: object) => {
          heard.push([id, Reflect.get(c, 'settings')]);
          return null;
        },
        commit: vi.fn(),
      },
    }));
    const settingsOf = (id: string) => (id === 'x' ? { features: { sleep: false } } : undefined);
    scoreOmnibox('hm', listening, ctx, settingsOf);
    expect(heard).toEqual([
      ['x', { features: { sleep: false } }],
      ['y', undefined],
    ]);
  });

  it('evaluates Local Automations with condition checks and cooldown protection', () => {
    localStorage.clear();
    const rules = [...DEFAULT_AUTOMATION_RECIPES];
    const fired = evaluateAutomations(rules, {
      event: 'journal.checkin_saved',
      pluginId: 'journal',
      day: '2026-12-30',
      data: { energy: 1 },
    });
    expect(fired.map((r) => r.id)).toContain('recipe-low-energy-battery');
    // Same day cooldown prevents duplicate spam!
    const again = evaluateAutomations(rules, {
      event: 'journal.checkin_saved',
      pluginId: 'journal',
      day: '2026-12-30',
      data: { energy: 1 },
    });
    expect(again).toHaveLength(0);
  });

  it('resolves Context Mode Scenes and falls back cleanly to default layout', async () => {
    const registry = createDefaultPluginRegistry();
    const store = new InMemoryDataStore({ persistToBrowserStorage: false });
    const ws = await loadOrBootstrapWorkspace(store, {
      uid: 'scene-u',
      displayName: 'Sam',
      email: null,
      photoUrl: null,
      provider: 'local-sandbox',
    });
    const tpl = BUILTIN_SCENE_TEMPLATES.find((s) => s.id === 'morning');
    expect(tpl).toBeDefined();
    if (!tpl) return;
    const scene = buildSceneFromTemplate(tpl, registry, ['habits', 'tasks', 'scripture']);
    const prefs = {
      ...ws.preferences,
      bentoLayouts: registry.buildStarterBentoLayouts(['habits', 'tasks']),
      scenes: [scene],
    };
    expect(resolveActiveLayouts(prefs, 'morning').layouts).toEqual(scene.layouts);
    expect(resolveActiveLayouts(prefs, 'default').layouts).toEqual(prefs.bentoLayouts);
  });

  it('hides the words of a kept verse and schedules spaced-repetition memory reviews', () => {
    const words = 'Some words a person typed from their own book';
    const hidden = (way: 'letters' | 'words') =>
      mask(words, way).filter((p) => p.shown !== undefined).length;
    expect(hidden('words')).toBeGreaterThan(0);
    expect(hidden('letters')).toBeGreaterThan(hidden('words'));

    const chosen = fresh('2026-12-30');
    const first = reviewed(chosen, true, chosen.next);
    expect(first).toMatchObject({ level: 1, reviews: 1 });

    const again = first && reviewed(first, false, first.next);
    expect(again?.level).toBe(0);
    expect(again && again.next > first.next).toBe(true);
  });

  it('computes Money Trip Envelopes and Annualized Bill Costs with exact integers', () => {
    const tx = {
      id: 't1',
      kind: 'expense' as const,
      day: '2026-12-30' as const,
      tz: 'UTC',
      at: '2026-12-30T10:00:00Z',
      by: 'u1',
      title: 'Ramen',
      category: 'Eating out',
      wallet: 'w1',
      amount: -1500,
      currency: 'EUR',
      home: 'EUR',
      homeAmount: -1500,
      fx: sameCurrency('2026-12-30'),
      tags: ['kyoto'],
    };
    expect(byTag([tx], 'EUR', null)).toEqual([['kyoto', { spent: 1500, count: 1 }]]);
    expect(
      annualBillCost(
        [
          {
            kind: 'bill',
            title: 'Fiber',
            amount: 4000,
            currency: 'EUR',
            category: 'Bills',
            wallet: 'w1',
            every: 'Monthly',
            due: '2027-01-01',
            anchor: 1,
            active: true,
          },
        ],
        'EUR',
        null,
      ),
    ).toBe(48_000);
  });

  it('round-trips Rhythm .ics calendar export/import and computes People/Home freshness decay', () => {
    const item = makeItem('u1', {
      kind: 'event' as const,
      title: 'Kyoto Flight',
      date: '2027-04-10' as const,
      body: 'Terminal 2',
      tags: [],
      links: [],
      activity: {},
    });
    const ics = exportEvents([item], 'Trifena');
    expect(ics).toContain('BEGIN:VEVENT');
    const { incoming } = readFile(ics, [], { home: 'Europe/Berlin', root: 'users/u1' });
    expect(incoming.map(({ payload: { title, date, body } }) => ({ title, date, body }))).toEqual([
      { title: 'Kyoto Flight', date: '2027-04-10', body: 'Terminal 2' },
    ]);

    expect(
      warmthRatio(
        {
          title: 'Mom',
          relationship: 'Family',
          cadenceDays: 30,
          lastConnected: '2026-12-30',
          favorites: '',
          giftIdeas: [],
          body: '',
          tags: [],
          links: [],
          activity: {},
        },
        '2026-12-30',
      ),
    ).toBe(1);
    expect(
      warmthRatio(
        {
          title: 'Mom',
          relationship: 'Family',
          cadenceDays: 30,
          lastConnected: '2026-11-25',
          favorites: '',
          giftIdeas: [],
          body: '',
          tags: [],
          links: [],
          activity: {},
        },
        '2026-12-30',
      ),
    ).toBe(0);
    expect(freshnessScore('2026-12-23', 14, '2026-12-30').pct).toBe(50);
  });

  it('validates 32-currency FX bands, BYOK redaction, Forge runtime & Sovereign v5 exports', async () => {
    const goodTable = {
      date: '2026-12-30',
      asOf: '2026-12-30',
      source: 'frankfurter' as const,
      rates: { ...REFERENCE_EUR_RATES_MICROS },
    };
    expect(withinReferenceBands(goodTable)).toBe(true);
    expect(withinReferenceBands({ ...goodTable, rates: { ...goodTable.rates, JPY: 100 } })).toBe(
      false,
    );

    const redacted = buildRedactedSummary(
      [
        { id: 'h1', pluginId: 'habits', label: 'Habits', value: 5, formattedValue: '5' },
        { id: 'm1', pluginId: 'money', label: 'Spend', value: 99999, formattedValue: '€999.99' },
      ],
      [],
      false,
    );
    expect(JSON.stringify(redacted)).not.toContain('999.99');
    expect(JSON.stringify(redacted)).toContain('Habits');

    expect(sanitizeForgeId('Sourdough Bakes!')).toBe('custom_sourdough_bakes');
    const tpl = FORGE_TEMPLATES[0];
    if (!tpl) throw Error('Missing template');
    const now = new Date().toISOString();
    const def = { ...tpl, createdAt: now, updatedAt: now };
    const manifest = createCustomPluginManifest(def);
    expect(manifest.id).toBe('custom_espresso');

    // Full v5 Forge backup + restore + Obsidian ZIP + Life Book HTML
    const store = new InMemoryDataStore({ persistToBrowserStorage: false });
    const registry = createDefaultPluginRegistry();
    const uid = 'forge-user';
    const ws = await loadOrBootstrapWorkspace(store, {
      uid,
      displayName: 'Sam',
      email: null,
      photoUrl: null,
      provider: 'local-sandbox',
    });
    await store.saveUserPreferences({ ...ws.preferences, customModules: [def] });
    syncCustomModules(registry, [def]);
    await store.documents.write([
      change(
        `users/${uid}/modules/${def.id}/items`,
        makeItem(uid, {
          title: 'Ethiopian Washed',
          date: '2026-12-30',
          values: { roaster: 'Barn', rating: 5 },
          notes: 'Bright jasmine finish',
          tags: ['coffee'],
          links: [],
          activity: { '2026-12-30': 1 },
        }),
      ),
    ]);

    const archive = await exportPersonalBackupJson(store, registry, uid);
    expect(archive.format).toBe('trifena-backup-v5');
    expect(archive.data.customPlugins.custom_espresso?.records.items).toHaveLength(1);

    const vaultFiles = buildMarkdownVaultFiles(archive);
    expect(vaultFiles.some((f) => f.path.includes('Ethiopian'))).toBe(true);
    const zip = buildZipArchive(vaultFiles);
    expect(zip[0]).toBe(0x50); // 'P'
    expect(zip[1]).toBe(0x4b); // 'K'
    const html = buildPrintableLifeBookHtml(archive);
    expect(html).toContain('Trifena Life Book');

    // Restore into clean store
    const clean = new InMemoryDataStore({ persistToBrowserStorage: false });
    const dry = await dryRunImportPersonalBackup(
      clean,
      uid,
      JSON.stringify(archive),
      'skip_existing',
    );
    expect(dry.summary.checksumVerified).toBe(true);
    await commitImportPersonalBackup(clean, uid, dry.archive, 'skip_existing');
    const restoredItems = await clean.documents.page(`users/${uid}/modules/custom_espresso/items`);
    expect(restoredItems).toHaveLength(1);
  });
});
