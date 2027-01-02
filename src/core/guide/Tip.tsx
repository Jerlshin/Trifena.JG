import { Sessions } from '@core/connections/Spaces';
import { type ReactNode, useContext, useEffect, useRef, useState } from 'react';
import { Lantern } from '../../design-system/Lantern';
import { ViewBoundary } from '../../design-system/Primitives';
import { door } from './door';

/**
 * A lantern beside something that can be explained. Nothing opens until someone asks for it. Around
 * a heading it stands at the end of it. With tips switched off only the heading is left, and the
 * page is laid out as if there had never been a lantern.
 */
export function Tip({
  about,
  name,
  of,
  grow = false,
  children,
}: {
  /** The room or the part of the app, and the tip: `habits.rest`. */
  about: string;
  name: string;
  /** The module whose access counts, where the tip is not named after it. */
  of?: string;
  /** The heading takes the room that is left in its line. */
  grow?: boolean;
  children?: ReactNode;
}) {
  const session = useContext(Sessions);
  const lamp = useRef<HTMLButtonElement>(null);
  const [open, set] = useState(false);
  // A page that is only put aside keeps its state. Its tip does not wait there with it.
  useEffect(() => () => set(false), []);
  const { Pane } = door;
  if (!session || !Pane || session.preferences.tips === false) return children ?? null;
  const close = () => set(false);
  const light = (
    <>
      <Lantern
        ref={lamp}
        label={`About ${name}`}
        lit={open}
        near={() => void Pane.preload()}
        press={() => {
          // Safari does not focus what is pressed, and the way back leads here.
          lamp.current?.focus({ preventScroll: true });
          set(!open);
        }}
      />
      {open && lamp.current && (
        <ViewBoundary fallback={() => <Unlit close={close} />}>
          <Pane about={about} name={name} of={of} anchor={lamp.current} close={close} />
        </ViewBoundary>
      )}
    </>
  );
  if (!children) return light;
  return (
    <div className={grow ? 'lit grow' : 'lit'}>
      {children}
      {light}
    </div>
  );
}
/** The words did not arrive. The lantern goes out, and another press asks again. */
function Unlit({ close }: { close: () => void }) {
  useEffect(close, []);
  return null;
}
