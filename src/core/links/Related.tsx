import { useSpace } from '@core/connections/Spaces';
import { related } from './graph';
export function Related({ id }: { id: string }) {
  const { index, jump } = useSpace();
  const current = index.find((i) => i.id === id);
  if (!current) return null;
  const links = related(current, index);
  return links.length ? (
    <div className="line quiet">
      Linked with{' '}
      {links.map((i) => (
        <button key={i.id} type="button" className="action" onClick={() => jump(i)}>
          {i.title}
        </button>
      ))}
    </div>
  ) : null;
}
