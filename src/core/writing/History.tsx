import type { Text } from '@core/data/drafts';
import { useEffect, useMemo, useState } from 'react';
import { Action } from '../../design-system/Primitives';
import { Sheet } from '../../design-system/Surface';
import { Differences } from './Compare';
import { compare } from './diff';
import { measure } from './markdown';
import { type Version, versionsOf } from './versions';

const moment = new Intl.DateTimeFormat(undefined, { dateStyle: 'medium', timeStyle: 'short' });

/** How a text was before, as far as this device remembers. */
export function Versions({
  uid,
  path,
  id,
  now,
  onKeep,
  close,
}: {
  uid: string;
  /** The same path and record that `useDraft` was given. */
  path: string;
  id: string;
  /** The text as it is at the moment. */
  now: Pick<Text, 'title' | 'body'>;
  /** Save this version as a record of its own, which then travels to other devices. */
  onKeep: (version: Version) => void;
  close: () => void;
}) {
  const [versions, set] = useState<Version[]>();
  const [chosen, choose] = useState<number>();
  useEffect(() => {
    let here = true;
    void versionsOf(uid, path, id).then((found) => here && set(found));
    return () => {
      here = false;
    };
  }, [uid, path, id]);
  const version = versions?.find((v) => v.at === chosen);
  const rows = useMemo(() => (version ? compare(version.body, now.body) : []), [version, now.body]);
  return (
    <Sheet title="Earlier versions" close={close}>
      <p className="quiet">
        These are only on this device. It remembers up to 20 versions of a text, at least ten
        minutes apart, until you sign out.
      </p>
      {!versions && <p role="status">Looking…</p>}
      {versions?.length === 0 && <p>Nothing earlier here yet.</p>}
      {versions && versions.length > 0 && (
        <ul className="versions">
          {versions.map((v) => {
            const { words } = measure(v.body);
            const open = v === version;
            return (
              <li key={v.at}>
                <button
                  type="button"
                  className="list-button"
                  aria-expanded={open}
                  onClick={() => choose(open ? undefined : v.at)}
                >
                  <time dateTime={new Date(v.at).toISOString()}>{moment.format(v.at)}</time>
                  <small>{words === 1 ? '1 word' : `${words.toLocaleString()} words`}</small>
                </button>
                {open && (
                  <div className="stack">
                    {v.title !== now.title && <p>Called “{v.title}” then.</p>}
                    {rows.some((r) => !r.same) ? (
                      <Differences rows={rows} left="Then" right="Now" />
                    ) : (
                      <p className="quiet">The text is the same as now.</p>
                    )}
                    <Action
                      tone="primary"
                      className="start"
                      onClick={() => {
                        onKeep(v);
                        close();
                      }}
                    >
                      Keep this one
                    </Action>
                  </div>
                )}
              </li>
            );
          })}
        </ul>
      )}
    </Sheet>
  );
}
