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
function ask({ plugin, omnibox }: Reader, text: string, ctx: CaptureContext) {
  try {
    const found = omnibox.match(text, ctx);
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
  ctx: CaptureContext,
  settingsOf: (plugin: string) => CaptureContext['settings'] = () => undefined,
): ScoredCandidate[] {
  const text = raw.trim();
  if (!text) return [];
  const known = (reader: Reader) => ({ ...ctx, settings: settingsOf(reader.plugin.id) });
  const found = readers.flatMap((reader) => ask(reader, text, known(reader)));
  if (found.length) return found.sort((a, b) => b.confidence - a.confidence);
  const order = findDay(text, ctx.today) ? ['tasks', 'notes'] : ['notes', 'tasks'];
  for (const id of order) {
    const reader = readers.find((r) => r.plugin.id === id);
    const plain =
      reader && ask(reader, `${id === 'tasks' ? 'task' : 'note'} ${text}`, known(reader));
    if (plain?.length) return plain.map((c) => ({ ...c, confidence: 0.1 }));
  }
  return [];
}
