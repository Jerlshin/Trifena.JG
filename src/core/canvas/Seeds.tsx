import type { PluginIconName } from '@core/plugins/types';
import { PluginIcon } from '@core/ui/Icon';

export interface Seed {
  id: string;
  name: string;
  icon: PluginIconName;
  /** What a tap begins, such as "Plan a trip". */
  first: string;
}
/** Four ways to come out of the ground. Which one a room gets never changes. */
const shoots = [
  'M20 46Q20 34 20 25M20 32Q10 31 8 21Q19 21 20 32M20 27Q22 16 33 15Q32 27 20 27',
  'M20 46Q21 32 19 18M20 36Q11 36 9 28Q18 27 20 36M20 30Q29 30 31 21Q21 21 20 30M19 18Q14 12 19 5Q25 12 19 18',
  'M20 46Q18 36 21 23M20 38Q29 37 31 28Q21 28 20 38M21 23Q13 21 14 12Q19 13 21 17Q23 13 28 12Q29 21 21 23',
  'M20 46Q19 38 20 29M20 29C13 29 11 21 15 16Q18 19 20 16Q22 19 25 16C29 21 27 29 20 29M20 41Q13 41 11 35Q18 34 20 41',
];
const kindOf = (id: string) => [...id].reduce((n, c) => n + c.charCodeAt(0), 0) % shoots.length;

/** Rooms that are on and still empty. They stand in the meadow at the end of Home, and a tap plants one. */
export function Seeds({ seeds, plant }: { seeds: Seed[]; plant: (id: string) => void }) {
  if (!seeds.length) return null;
  return (
    <section className="seeds" aria-labelledby="seeds">
      <h2 id="seeds">Quiet rooms</h2>
      <p className="quiet">Nothing is asked of you here. Tap one, and its first page opens.</p>
      <ul>
        {seeds.map((s) => (
          <li key={s.id}>
            <button type="button" className="seed" onClick={() => plant(s.id)}>
              <svg viewBox="0 0 40 48" aria-hidden="true" data-shoot={kindOf(s.id)}>
                <path d={shoots[kindOf(s.id)]} />
              </svg>
              <span className="seed-name">
                <PluginIcon name={s.icon} className="module-icon" />
                {s.name}
              </span>
              <small>{s.first}</small>
            </button>
          </li>
        ))}
      </ul>
    </section>
  );
}
