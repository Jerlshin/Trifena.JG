import type {
  CaptureCandidate,
  CaptureContext,
  Omnibox,
  TrifenaPluginManifest,
} from '@core/plugins/types';
import { findDay } from '@shared/capture';

export interface Reader {
  plugin: Pick<TrifenaPluginManifest, 'id' | 'displayName'>;
  omnibox: Omnibox;
}
export interface ScoredCandidate extends CaptureCandidate {
  pluginName: string;
}
/** Matchers arrive with the capture sheet. One that cannot be fetched leaves the others working. */
export async function loadReaders(manifests: readonly TrifenaPluginManifest[]): Promise<Reader[]> {
  const found = await Promise.all(
    manifests.map(async (plugin) => {
      const omnibox = await plugin.omnibox?.().catch(() => undefined);
      return omnibox ? [{ plugin, omnibox }] : [];
    }),
  );
  return found.flat();
}
/** Each module hears its own settings and nobody else's. */
export interface Hearing extends CaptureContext {
  settingsOf?: (plugin: string) => Record<string, unknown> | undefined;
}
function ask({ plugin, omnibox }: Reader, text: string, { settingsOf, ...ctx }: Hearing) {
  try {
    const settings = settingsOf?.(plugin.id);
    const found = omnibox.match(text, settings ? { ...ctx, settings } : ctx);
    return found && found.confidence > 0 ? [{ ...found, pluginName: plugin.displayName }] : [];
  } catch {
    // One module that stumbles over a word must not take the line away from the others.
    return [];
  }
}
/**
 * What a line of text could become, best guess first. Text that no module recognises becomes a task
 * when it names a day and a note otherwise, so nothing typed is ever dropped.
 */
export function scoreOmnibox(
  raw: string,
  readers: readonly Reader[],
  ctx: Hearing,
): ScoredCandidate[] {
  const text = raw.trim();
  if (!text) return [];
  const found = readers.flatMap((reader) => ask(reader, text, ctx));
  if (found.length) return found.sort((a, b) => b.confidence - a.confidence);
  const order = findDay(text, ctx.today) ? ['tasks', 'notes'] : ['notes', 'tasks'];
  for (const id of order) {
    const reader = readers.find((r) => r.plugin.id === id);
    const plain = reader && ask(reader, `${id === 'tasks' ? 'task' : 'note'} ${text}`, ctx);
    if (plain?.length) return plain.map((c) => ({ ...c, confidence: 0.1 }));
  }
  return [];
}
