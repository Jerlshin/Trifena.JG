/** The drawings of public/art/prints.svg, cut by scripts/prints.mjs. */
export type Motif =
  | 'acorn'
  | 'blossom'
  | 'boat'
  | 'book'
  | 'cups'
  | 'dandelion'
  | 'dove'
  | 'entwined'
  | 'falling'
  | 'hill'
  | 'lantern'
  | 'lotus'
  | 'lovebirds'
  | 'moonbough'
  | 'nest'
  | 'quill'
  | 'rings'
  | 'sprouts'
  | 'summit'
  | 'swallows'
  | 'swans'
  | 'trees'
  | 'wheat'
  | 'wildflowers';

/** The drawing that belongs to a room. It stands over its page and in the corner of its widget. */
const rooms: Record<string, Motif> = {
  habits: 'entwined',
  tasks: 'hill',
  notes: 'quill',
  journal: 'moonbough',
  scripture: 'dove',
  money: 'wheat',
  analytics: 'rings',
  goals: 'summit',
  rhythm: 'swallows',
  body: 'lotus',
  people: 'lovebirds',
  travel: 'boat',
  home: 'nest',
  library: 'book',
  hearth: 'cups',
  decisions: 'dandelion',
  river: 'swans',
  connections: 'trees',
  rituals: 'lantern',
  forge: 'wildflowers',
  plugins: 'sprouts',
  settings: 'blossom',
};
export const printOf = (room: string): Motif => rooms[room] ?? 'wildflowers';

/**
 * Small two-ink cuts. Their silhouettes stay distinct even on a monochrome page. They say nothing
 * that words do not say, and the sheet they come from is kept on the device like the large prints.
 */
export function Print({ motif = 'boat' }: { motif?: Motif }) {
  return (
    <svg className="cut" viewBox="0 0 120 72" aria-hidden="true" data-motif={motif}>
      <use href={`/art/prints.svg#${motif}`} />
    </svg>
  );
}
