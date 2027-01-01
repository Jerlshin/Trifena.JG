import { ArrowUpRight } from 'lucide-react';
import type { ReactNode } from 'react';

/** The way from a widget into its room. The arrow stays small and says its name when someone is near. */
export function Door({ go, children }: { go: () => void; children: ReactNode }) {
  return (
    <button type="button" className="way-in" onClick={go}>
      <span className="way-name">{children}</span>
      <ArrowUpRight size={18} aria-hidden="true" />
    </button>
  );
}
/** The head of every widget on Home. What stands under it takes the form of its room. */
export function Crest({
  title,
  kicker,
  mark,
  line,
  door,
  go,
}: {
  title: ReactNode;
  kicker?: ReactNode;
  /** A small figure before the name, such as the ring of the day. */
  mark?: ReactNode;
  /** One sentence under the name. */
  line?: ReactNode;
  /** Names the way in, such as "Open habits". */
  door?: string;
  go?: () => void;
}) {
  return (
    <header className="crest">
      {mark}
      <div>
        {kicker && <span className="eyebrow">{kicker}</span>}
        <h2 dir="auto">{title}</h2>
        {line}
      </div>
      {door && go && <Door go={go}>{door}</Door>}
    </header>
  );
}
