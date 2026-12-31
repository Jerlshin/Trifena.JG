import { type Item, makeItem } from '@core/data/item';
import { keep, pathOf } from '@core/data/save';
import { entityUri, linkable } from '@core/links/graph';
import { everyItem, rootOf } from '@core/plugins/live';
import type {
  CaptureCandidate,
  CaptureContext,
  CommitResult,
  SpaceContext,
} from '@core/plugins/types';
import { findTags, without } from '@shared/capture';
import { getTodayLocalDate } from '@shared/dates/localDate';
import type { Note } from './engine';

const same = (a: string, b: string) => linkable(a).toLowerCase() === linkable(b).toLowerCase();

/** `[[Ideas]] solar kettle` adds a line to the note with exactly that title. */
function addition(raw: string, index: CaptureContext['index']): CaptureCandidate | null {
  const [, name = '', line = ''] = /^\[\[([^\]\n|]+)\]\]:?\s+(\S[\s\S]*)$/.exec(raw) ?? [];
  const title = name.trim();
  if (!title || !line) return null;
  const known = index.filter((i) => same(i.title, title));
  const target = known.find((i) => i.pluginId === 'notes');
  // A task or a book of that name cannot take a line. Then this is a note that mentions it.
  if (!target && known.length) return null;
  return {
    pluginId: 'notes',
    actionId: target ? 'append' : 'quick-note',
    confidence: target ? 0.96 : 0.7,
    previewTitle: line,
    previewChips: [
      { label: target ? `Added to ${target.title}` : `New note: ${title}`, tone: 'accent' },
    ],
    parsedPayload: { to: title, line, id: target?.id },
  };
}

export function match(raw: string, { index }: Pick<CaptureContext, 'index'>) {
  const trimmed = raw.trim();
  if (trimmed.length < 3) return null;
  const more = addition(trimmed, index);
  if (more) return more;
  // Anything else becomes a note as well, once no other module recognises it.
  const asked = /^(?:note|jot|idea)(?::\s*|\s+)/i.exec(trimmed)?.[0];
  const text = trimmed.slice(asked?.length ?? 0).trim();
  if (!asked || !text) return null;
  const tags = findTags(text);
  // Only a single line is tidied up. In a longer text a tag may belong to a sentence.
  const words = text.includes('\n') ? text : without(text, ...tags) || text;
  return {
    pluginId: 'notes',
    actionId: 'quick-note',
    confidence: 0.92,
    previewTitle: words.split('\n')[0]?.slice(0, 80) ?? words,
    previewChips: [
      { label: 'Note', tone: 'accent' },
      ...tags.slice(0, 3).map((t) => ({ label: `#${t.value}` })),
    ],
    parsedPayload: { text: words, tags: tags.map((t) => t.value) },
  } satisfies CaptureCandidate;
}

export async function commit(
  ctx: SpaceContext,
  parsed: Record<string, unknown>,
): Promise<CommitResult> {
  const { note, sealed, sealedWords, written } = await import('./engine');
  const root = rootOf(ctx);
  const index = ctx.index ?? [];
  const day = getTodayLocalDate(ctx.timezone);
  const fresh = (title: string, body: string, tags: string[] = []) => {
    const payload = { ...note(title, body, day, index), tags };
    return keep(ctx, 'notes', makeItem(ctx.viewerUid, payload, ctx.spaceType === 'circle'));
  };
  if (typeof parsed.to !== 'string') {
    const { title, body } = written(String(parsed.text ?? ''));
    return fresh(title, body, (parsed.tags as string[] | undefined) ?? []);
  }

  const { to, line, id } = parsed as { to: string; line: string; id?: string };
  if (!ctx.repo || ctx.readOnly)
    return { ok: false, why: 'You can look here, but not add anything.' };
  const notes = await everyItem<Item<Note>>({ ...ctx, thrifty: false }, 'notes');
  const item = notes.find((n) => n.id === id) ?? notes.find((n) => same(n.payload.title, to));
  if (!item) return fresh(to, line);
  const { payload } = item;
  if (sealed(payload) && payload.capsule)
    return {
      ok: false,
      why: `“${payload.title}” is sealed. ${sealedWords(payload.capsule.unlockDate, ctx.spaceType === 'circle')}.`,
    };
  const [{ append }, { effective, permits }] = await Promise.all([
    import('./append'),
    import('@core/connections/model'),
  ]);
  const allowed = effective('editor', ctx.effectiveScope, item.cap);
  if (!permits(allowed, item.author === ctx.viewerUid ? 'contribute' : 'full_edit'))
    return { ok: false, why: `You can read “${payload.title}”, but not write in it.` };
  const path = pathOf({ root, plugin: 'notes' });
  const undo = await append({ repo: ctx.repo, uid: ctx.viewerUid, root, path, index }, item, line);
  if (!undo) return { ok: false, why: `“${payload.title}” is full. Start a second note.` };
  return {
    ok: true,
    uri: entityUri(root, 'notes', 'items', item.id),
    label: `${line.split('\n')[0]?.slice(0, 60)} · added to ${payload.title}`,
    undo,
  };
}
