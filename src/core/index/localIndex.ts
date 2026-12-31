import type { Reference } from '@core/links/types';
import { whenIdle } from '@core/ui/idle';

export interface IndexedEntity {
  uri: string;
  spaceRoot: string;
  pluginId: string;
  entityType: string;
  id: string;
  title: string;
  subtitle?: string;
  snippet?: string;
  tags: string[];
  areaId?: string;
  dates?: string[];
  links?: Reference[];
  routePath: string;
  updatedAt: string;
}

const DB_PREFIX = 'trifena_index_v2_';
const STORE = 'entities';

/**
 * In-memory mirror backed lazily by IndexedDB so search, backlinks, and tag/area lenses resolve
 * in < 5ms with 0 Firestore reads and 0 `structuredClone` overhead.
 */
class LocalSecondaryIndex {
  private uid = '';
  private rows = new Map<string, IndexedEntity>();
  private hydrated = false;
  /** Rows to store and addresses to forget, written together when nothing else is happening. */
  private pending = new Map<string, IndexedEntity | null>();
  private planned?: () => void;
  private changes = 0;
  private listeners = new Set<() => void>();
  /** For screens that show titles. The number changes whenever a title might have. */
  readonly version = () => this.changes;
  readonly subscribe = (tell: () => void) => {
    this.listeners.add(tell);
    return () => this.listeners.delete(tell);
  };
  private changed() {
    this.changes++;
    for (const tell of [...this.listeners]) tell();
  }

  private openDb(uid: string): Promise<IDBDatabase | null> {
    if (typeof indexedDB === 'undefined') return Promise.resolve(null);
    return new Promise((resolve) => {
      try {
        const req = indexedDB.open(`${DB_PREFIX}${uid}`, 1);
        req.onupgradeneeded = () => {
          const db = req.result;
          if (!db.objectStoreNames.contains(STORE)) {
            db.createObjectStore(STORE, { keyPath: 'uri' });
          }
        };
        req.onsuccess = () => resolve(req.result);
        req.onerror = () => resolve(null);
      } catch {
        resolve(null);
      }
    });
  }

  async bind(uid: string): Promise<void> {
    if (this.uid === uid && this.hydrated) return;
    if (this.uid !== uid) this.switchTo(uid);
    this.hydrated = true;
    const db = await this.openDb(uid);
    if (!db) return;
    await new Promise<void>((resolve) => {
      try {
        const tx = db.transaction(STORE, 'readonly');
        const req = tx.objectStore(STORE).getAll();
        req.onsuccess = () => {
          for (const item of (req.result as IndexedEntity[]) ?? []) {
            // Earlier versions kept titles from shared spaces here. They do not belong on disk.
            if (item.spaceRoot !== `users/${uid}`) {
              this.pending.set(item.uri, null);
              continue;
            }
            // Whatever a screen has delivered meanwhile is newer than the stored copy.
            if (!this.rows.has(item.uri) && this.pending.get(item.uri) !== null)
              this.rows.set(item.uri, item);
          }
          db.close();
          this.plan();
          this.changed();
          resolve();
        };
        req.onerror = () => {
          db.close();
          resolve();
        };
      } catch {
        db.close();
        resolve();
      }
    });
  }

  private switchTo(uid: string) {
    this.uid = uid;
    this.rows.clear();
    this.pending.clear();
    this.hydrated = false;
  }

  upsertMany(uid: string, items: IndexedEntity[]): void {
    if (!items.length) return;
    if (this.uid !== uid) this.switchTo(uid);
    let news = false;
    for (const item of items) {
      const known = this.rows.get(item.uri);
      this.rows.set(item.uri, item);
      if (known?.updatedAt === item.updatedAt) continue;
      this.pending.set(item.uri, item);
      news = true;
    }
    this.plan();
    if (news) this.changed();
  }

  removeSpacePluginMissing(
    uid: string,
    spaceRoot: string,
    pluginId: string,
    keepUris: Set<string>,
  ): void {
    if (this.uid !== uid) return;
    let news = false;
    for (const [uri, row] of this.rows) {
      if (row.spaceRoot === spaceRoot && row.pluginId === pluginId && !keepUris.has(uri)) {
        this.rows.delete(uri);
        this.pending.set(uri, null);
        news = true;
      }
    }
    this.plan();
    if (news) this.changed();
  }

  private plan(): void {
    if (!this.pending.size || this.planned) return;
    this.planned = whenIdle(() => {
      this.planned = undefined;
      const batch = [...this.pending];
      this.pending.clear();
      void this.persist(this.uid, batch);
    });
  }

  private async persist(uid: string, batch: [string, IndexedEntity | null][]): Promise<void> {
    const db = await this.openDb(uid);
    if (!db) return;
    await new Promise<void>((resolve) => {
      const done = () => {
        db.close();
        resolve();
      };
      try {
        const tx = db.transaction(STORE, 'readwrite');
        const store = tx.objectStore(STORE);
        for (const [uri, item] of batch)
          if (item) store.put(item);
          else store.delete(uri);
        tx.oncomplete = done;
        tx.onerror = done;
        tx.onabort = done;
      } catch {
        done();
      }
    });
  }

  listSpace(spaceRoot: string, allowedPlugins?: Set<string>): IndexedEntity[] {
    const out: IndexedEntity[] = [];
    for (const row of this.rows.values()) {
      if (row.spaceRoot !== spaceRoot) continue;
      if (allowedPlugins && !allowedPlugins.has(row.pluginId)) continue;
      out.push(row);
    }
    return out;
  }

  search(
    spaceRoot: string,
    query: string,
    allowedPlugins?: Set<string>,
    limit = 20,
  ): IndexedEntity[] {
    const q = query.trim().toLowerCase();
    const terms = q ? q.split(/\s+/).filter(Boolean) : [];
    const matches: Array<{ score: number; row: IndexedEntity }> = [];
    for (const row of this.rows.values()) {
      if (row.spaceRoot !== spaceRoot) continue;
      if (allowedPlugins && !allowedPlugins.has(row.pluginId)) continue;
      if (!terms.length) {
        matches.push({ score: 1, row });
        continue;
      }
      const titleLow = row.title.toLowerCase();
      const hay = `${titleLow} ${(row.subtitle ?? '').toLowerCase()} ${(row.snippet ?? '').toLowerCase()} ${row.tags.join(' ').toLowerCase()} ${row.areaId ?? ''}`;
      if (!terms.every((t) => hay.includes(t))) continue;
      const score =
        titleLow === q ? 100 : titleLow.startsWith(q) ? 50 : titleLow.includes(q) ? 20 : 5;
      matches.push({ score, row });
    }
    return matches
      .sort((a, b) => b.score - a.score || b.row.updatedAt.localeCompare(a.row.updatedAt))
      .slice(0, limit)
      .map((m) => m.row);
  }

  backlinks(
    spaceRoot: string,
    targetPlugin: string,
    targetId: string,
    allowedPlugins?: Set<string>,
  ): IndexedEntity[] {
    const out: IndexedEntity[] = [];
    for (const row of this.rows.values()) {
      if (row.spaceRoot !== spaceRoot) continue;
      if (row.pluginId === targetPlugin && row.id === targetId) continue;
      if (allowedPlugins && !allowedPlugins.has(row.pluginId)) continue;
      const hasLink = row.links?.some(
        (l) => l.targetPlugin === targetPlugin && l.targetId === targetId,
      );
      if (hasLink) out.push(row);
    }
    return out;
  }

  allTags(spaceRoot: string, allowedPlugins?: Set<string>): string[] {
    const tags = new Set<string>();
    for (const row of this.rows.values()) {
      if (row.spaceRoot !== spaceRoot) continue;
      if (allowedPlugins && !allowedPlugins.has(row.pluginId)) continue;
      for (const t of row.tags) if (t.trim()) tags.add(t.trim().toLowerCase());
    }
    return [...tags].sort();
  }

  byTag(spaceRoot: string, tag: string, allowedPlugins?: Set<string>): IndexedEntity[] {
    const norm = tag.trim().toLowerCase();
    return this.listSpace(spaceRoot, allowedPlugins).filter((row) =>
      row.tags.some((t) => t.trim().toLowerCase() === norm),
    );
  }

  byArea(spaceRoot: string, areaId: string, allowedPlugins?: Set<string>): IndexedEntity[] {
    return this.listSpace(spaceRoot, allowedPlugins).filter((row) => row.areaId === areaId);
  }

  async clear(uid?: string): Promise<void> {
    const target = uid ?? this.uid;
    this.rows.clear();
    this.pending.clear();
    this.planned?.();
    this.planned = undefined;
    this.hydrated = false;
    if (!target || typeof indexedDB === 'undefined') return;
    await new Promise<void>((resolve) => {
      try {
        const req = indexedDB.deleteDatabase(`${DB_PREFIX}${target}`);
        req.onsuccess = () => resolve();
        req.onerror = () => resolve();
        req.onblocked = () => resolve();
      } catch {
        resolve();
      }
    });
  }
}

export const localIndex = new LocalSecondaryIndex();
