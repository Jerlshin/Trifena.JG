import { useSpace } from '@core/connections/Spaces';
import type { Guide } from '@core/plugins/types';
import { Lock, UserRound, Users } from 'lucide-react';
import { type ReactNode, useEffect, useState } from 'react';
import { Beside } from '../../design-system/Beside';
import { Sheet } from '../../design-system/Surface';
import { useMedia } from '../../design-system/useMedia';
import type { PaneProps } from './door';
import { fetchGuide, guideAtHand } from './load';
import { guides } from './topics';
import { told, viewOf } from './words';

/** One tip: what it is, why it is here, how to use it well, and who can see it. */
export default function Pane({ about, name, of, anchor, close }: PaneProps) {
  const session = useSpace();
  const small = useMedia('(max-width: 767px)');
  const touch = useMedia('(hover: none) and (pointer: coarse)');
  const at = about.indexOf('.');
  const area = about.slice(0, at);
  const room = session.registry.getById(of ?? area);
  const own = !guides[area];
  const [words, set] = useState<Guide | undefined>(own ? guideAtHand(area) : guides[area]);
  const [lost, lose] = useState(false);
  useEffect(() => {
    if (words) return;
    let here = true;
    const manifest = session.registry.getById(area);
    (manifest ? fetchGuide(manifest) : Promise.resolve({})).then(
      (guide) => here && set(guide),
      () => here && lose(true),
    );
    return () => {
      here = false;
    };
  }, []);
  // The lantern is lit already. The glass comes with the words, so it never has to grow.
  if (!words && !lost) return null;
  const topic = words?.[about.slice(at + 1)];
  const { what, why, well, seen } = told(
    topic ?? { what: 'This tip has not reached your device yet. It needs a connection once.' },
    viewOf(session, room?.id, touch),
    topic ? room : undefined,
  );
  const { mine, space } = session;
  const Who = mine ? Lock : space.circle ? Users : UserRound;
  const body: ReactNode = (
    <div className="told">
      <p className="told-what">{what}</p>
      {why && <p>{why}</p>}
      {well.length > 0 && (
        <ul>
          {well.map((line) => (
            <li key={line.name + line.words}>
              {line.name && <strong>{line.name}</strong>} {line.words}
            </li>
          ))}
        </ul>
      )}
      {seen && (
        <p
          className="told-seen"
          data-space={mine ? 'private' : space.circle ? 'circle' : 'partner'}
        >
          <Who size={16} aria-hidden="true" />
          <span>{seen}</span>
        </p>
      )}
    </div>
  );
  const title = name.charAt(0).toUpperCase() + name.slice(1);
  return small ? (
    <Sheet title={title} close={close}>
      {body}
    </Sheet>
  ) : (
    <Beside anchor={anchor} title={title} close={close}>
      {body}
    </Beside>
  );
}
