import { ArrowLeft, ArrowRight } from 'lucide-react';
import { Action } from '../../design-system/Primitives';

/** Earlier and later, around the name of what is on the page. */
export function Turn({
  name,
  unit,
  back,
  on,
}: {
  name: string;
  unit: string;
  back: () => void;
  on?: () => void;
}) {
  return (
    <header className="line">
      <Action tone="ghost" aria-label={`Earlier ${unit}`} onClick={back}>
        <ArrowLeft size={18} aria-hidden="true" />
      </Action>
      <h2 className="grow">{name}</h2>
      <Action tone="ghost" aria-label={`Later ${unit}`} disabled={!on} onClick={on}>
        <ArrowRight size={18} aria-hidden="true" />
      </Action>
    </header>
  );
}
