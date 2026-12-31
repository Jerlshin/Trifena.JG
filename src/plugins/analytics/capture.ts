import type { CaptureCandidate, CommitResult, Omnibox } from '@core/plugins/types';
import { wonder } from './asked';

const line = /^insights?:?\s+(.+?)\s+(?:and|with|vs\.?|versus|&)\s+(.+)$/i;
/** `insights sleep and mood` opens that comparison. The word at the front has to be there. */
export const match: Omnibox['match'] = (raw): CaptureCandidate | null => {
  const [, a, b] = line.exec(raw.trim()) ?? [];
  if (!a || !b) return null;
  return {
    pluginId: 'analytics',
    actionId: 'compare',
    confidence: 0.98,
    previewTitle: `Compare ${a} with ${b}`,
    previewChips: [{ label: 'Nothing is saved' }],
    parsedPayload: { a, b },
  };
};
export const commit: Omnibox['commit'] = async (_, { a, b }): Promise<CommitResult> => {
  if (typeof a !== 'string' || typeof b !== 'string')
    return { ok: false, why: 'Name two measures, such as “insights sleep and mood”.' };
  wonder([a, b]);
  return { ok: true, uri: '', label: `${a} and ${b}`, open: '/p/analytics' };
};
