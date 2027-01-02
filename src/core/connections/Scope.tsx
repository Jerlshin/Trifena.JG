import { Tip } from '@core/guide/Tip';
import { ChevronDown, Lock, UserRound, Users } from 'lucide-react';
import { useState } from 'react';
import { Sheet } from '../../design-system/Surface';
import { useSpace } from './Spaces';

/** Which space this is, and the way to another. */
export function Switcher() {
  const { space, spaces, select, mine, navigate } = useSpace();
  const [open, set] = useState(false);
  const Scope = mine ? Lock : space.circle ? Users : UserRound;
  return (
    <>
      <button
        type="button"
        className="switch-space"
        aria-haspopup="dialog"
        aria-expanded={open}
        aria-label={`Switch space, ${space.title}`}
        onClick={() => set(true)}
      >
        <Scope size={16} />
        <span>{space.title}</span>
        <ChevronDown size={15} />
      </button>
      {open && (
        <Sheet title="Switch space" close={() => set(false)}>
          <Tip about="sharing.spaces" name="your spaces">
            <p className="quiet">Choose where to work. Your private records stay in Mine.</p>
          </Tip>
          {spaces.map((s) => (
            <button
              type="button"
              className="destination space-row"
              data-space={s.circle ? 'circle' : s === spaces[0] ? 'private' : 'partner'}
              key={s.root}
              aria-pressed={s === space}
              onClick={() => {
                set(false);
                select(s.root);
              }}
            >
              {s.circle ? <Users /> : s === spaces[0] ? <Lock /> : <UserRound />}
              <span>
                {s.title}
                <small>
                  {s.circle
                    ? `Us · ${s.role}`
                    : s === spaces[0]
                      ? 'Only you'
                      : 'Shared profile · by permission'}
                </small>
              </span>
            </button>
          ))}
          <button
            type="button"
            className="action tonal"
            onClick={() => {
              set(false);
              navigate('/connections');
            }}
          >
            Manage connections
          </button>
        </Sheet>
      )}
    </>
  );
}

export function ScopeBanner({ path }: { path: string }) {
  const { space, mine, select, context } = useSpace();
  if (mine) return null;
  const p = path.startsWith('/p/') ? path.split('/')[2] : undefined;
  return (
    <div className="line scope">
      <Tip about="sharing.here" name="this space" grow>
        <span>
          {space.circle ? 'Us' : 'Shared profile'} · {space.title} ·{' '}
          {p
            ? context(p).effectiveScope.replaceAll('_', ' ')
            : space.role === 'viewer'
              ? 'View only'
              : 'Access by module'}
        </span>
      </Tip>
      <button type="button" className="action" onClick={() => select('')}>
        Return to Mine
      </button>
    </div>
  );
}
