import type { UserPreferences } from '@shared/schemas/base';
import { Check } from 'lucide-react';
import { Print } from '../../design-system/Print';
import { firstStyle, firstWorld, lights, styles, worlds } from './useTheme';

/** A page in small. It is made of the same tokens as every room, so it cannot promise anything else. */
export function Stage({ preferences: p }: { preferences: UserPreferences }) {
  const world = worlds.find(([id]) => id === (p.artWorld ?? firstWorld));
  const style = styles.find(([id]) => id === (p.artStyle ?? firstStyle));
  const light = lights.find(([id]) => id === p.themeMode);
  return (
    <aside className="stage" aria-label="Live preview">
      <div className="stage-view" aria-hidden="true">
        <span className="stage-shore" />
        <span className="stage-sky" />
        <p className="stage-title">
          Good <em>day</em>
        </p>
        <div className="stage-sheet">
          <div className="stage-crest">
            <span>
              <small>Today</small>
              <strong>A quiet start</strong>
            </span>
            <Print motif="hill" />
          </div>
          <p>
            <i className="done">
              <Check size={12} />
            </i>
            Water the basil
          </p>
          <p>
            <i />
            Write to Mara
          </p>
          <b>Begin</b>
        </div>
      </div>
      <p className="stage-name">
        <strong>
          {world?.[1]} · {light?.[1]}
        </strong>
        <span className="quiet">{style?.[1]}</span>
      </p>
    </aside>
  );
}
