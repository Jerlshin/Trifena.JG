import type { Guide, TrifenaPluginManifest } from '@core/plugins/types';
import { fetchAhead, fetchCode } from '@core/recovery';

const known = new Map<string, Guide>();
/** The tips of one module, if they are on this device already. */
export const guideAtHand = (id: string) => known.get(id);
export async function fetchGuide({ id, guide }: TrifenaPluginManifest): Promise<Guide> {
  const here = known.get(id);
  if (here || !guide) return here ?? {};
  const words = (await fetchCode(guide)).default;
  known.set(id, words);
  return words;
}
/** The same before anyone asks. Says whether the words are here. */
export async function guideAhead({ id, guide }: TrifenaPluginManifest): Promise<boolean> {
  if (!guide || known.has(id)) return true;
  const words = (await fetchAhead(guide))?.default;
  if (words) known.set(id, words);
  return !!words;
}
