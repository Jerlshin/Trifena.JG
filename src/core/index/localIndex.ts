import type { Reference } from '@core/links/types';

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
    this.uid = uid;
    this.rows.clear();
    this.hydrated = true;
    const db = await this.openDb(uid);
    if (!db) return;
    await new Promise<void>((resolve) => {
      try {
        const tx = db.transaction(STORE, 'readonly');
        const req = tx.objectStore(STORE).getAll();
        req.onsuccess = () => {
          for (const item of (req.result as IndexedEntity[]) ?? []) {
            this.rows.set(item.uri, item);
          }
          db.close();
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

  upsertMany(uid: string, items: IndexedEntity[]): void {
    if (!items.length) return;
    if (this.uid !== uid) {
      this.uid = uid;
      this.rows.clear();
    }
    for (const item of items) {
      this.rows.set(item.uri, item);
    }
    void this.persistBatch(uid, items);
  }

  removeSpacePluginMissing(
    uid: string,
    spaceRoot: string,
    pluginId: string,
    keepUris: Set<string>,
  ): void {
    if (this.uid !== uid) return;
    const removed: string[] = [];
    for (const [uri, row] of this.rows) {
      if (row.spaceRoot === spaceRoot && row.pluginId === pluginId && !keepUris.has(uri)) {
        this.rows.delete(uri);
        removed.push(uri);
      }
    }
    if (removed.length) void this.deleteKeys(uid, removed);
  }

  private async persistBatch(uid: string, items: IndexedEntity[]): Promise<void> {
    const db = await this.openDb(uid);
    if (!db) return;
    await new Promise<void>((resolve) => {
      try {
        const tx = db.transaction(STORE, 'readwrite');
        const store = tx.objectStore(STORE);
        for (const item of items) store.put(item);
        tx.oncomplete = () => {
          db.close();
          resolve();
        };
        tx.onerror = () => {
          db.close();
          resolve();
        };
      } catch {
        db.close();
        resolve();
      }
    });
  }

  private async deleteKeys(uid: string, uris: string[]): Promise<void> {
    const db = await this.openDb(uid);
    if (!db) return;
    await new Promise<void>((resolve) => {
      try {
        const tx = db.transaction(STORE, 'readwrite');
        const store = tx.objectStore(STORE);
        for (const uri of uris) store.delete(uri);
        tx.oncomplete = () => {
          db.close();
          resolve();
        };
        tx.onerror = () => {
          db.close();
          resolve();
        };
      } catch {
        db.close();
        resolve();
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
