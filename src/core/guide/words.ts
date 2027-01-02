import { grantable, modules } from '@core/connections/model';
import type { Session } from '@core/connections/Spaces';
import { featureEnabled } from '@core/plugins/live';
import type {
  GuideTopic,
  GuideView,
  GuideWords,
  PermissionScope,
  TrifenaPluginManifest,
} from '@core/plugins/types';

const may: Record<PermissionScope, string> = {
  private: 'This room is closed to you here',
  summary_only: 'You see totals and nothing behind them',
  view_only: 'You can look and change nothing',
  comment: 'You can look and comment',
  contribute: 'You can add things and change your own',
  full_edit: 'You can change everything',
};

/** Where the person stands, and what that lets them do in one room. */
export function viewOf(session: Session, plugin: string | undefined, touch: boolean): GuideView {
  const { space, mine, registry } = session;
  const manifest = plugin ? registry.getById(plugin) : undefined;
  const context = manifest ? session.context(manifest.id) : undefined;
  return {
    where: mine ? 'mine' : space.circle ? 'circle' : 'shared',
    name: space.title.replace(/ · Circle$/, '').replace(/^Viewing (.+)’s shared space$/, '$1'),
    role: space.role,
    scope: context?.effectiveScope ?? 'private',
    touch,
    on: (feature) =>
      featureEnabled(
        context?.settings,
        feature,
        manifest?.subFeatures?.find((f) => f.key === feature)?.defaultEnabled,
      ),
  };
}

/**
 * Who can see what is written in this room. It follows the lists the permissions themselves are
 * made from, so it cannot promise more than they keep.
 */
export function seenBy(
  { where, name, scope }: GuideView,
  { id, derived, sharingTier }: TrifenaPluginManifest,
): string {
  const custom = id.startsWith('custom_');
  if (where === 'shared') return `${name} opened this to you. ${may[scope]}.`;
  if (where === 'circle')
    return `Everyone in ${name} who may open this room sees what is in it. ${may[scope]}.`;
  if (derived) return 'Only you. It is worked out on this device from your own records.';
  const shareable = custom ? sharingTier !== 'personal_only' : grantable.includes(id);
  if (shareable)
    return custom
      ? 'Only you. A circle you let in has entries of its own.'
      : 'Only you, until you share something yourself.';
  return (modules as readonly string[]).includes(id)
    ? 'Only you, always. What you keep here can never be shared. A circle has its own room for what you do together.'
    : 'Only you, always. What you keep here can never be shared.';
}

const say = (words: GuideWords | undefined, view: GuideView) =>
  typeof words === 'function' ? words(view) : (words ?? '');
/** A tip in the words that are true for this person, here and now. */
export function told(topic: GuideTopic, view: GuideView, room?: TrifenaPluginManifest) {
  return {
    what: say(topic.what, view),
    why: say(topic.why, view),
    well: (topic.well ?? [])
      .map((line) =>
        Array.isArray(line)
          ? { name: line[0] as string, words: say(line[1] as GuideWords, view) }
          : { name: '', words: say(line as GuideWords, view) },
      )
      .filter((line) => line.words),
    seen: topic.seen === undefined ? (room ? seenBy(view, room) : '') : say(topic.seen, view),
  };
}
