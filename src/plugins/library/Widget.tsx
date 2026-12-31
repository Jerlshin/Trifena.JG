import { useSpace } from '@core/connections/Spaces';
import { Action } from '../../design-system/Primitives';
import { Shelf } from '../../design-system/Shelf';
import { Far } from './Desk';
import { byLastRead, count, endOf, glance, placeWords, type Shelved } from './engine';
import { PlaceForm } from './Place';
import { spineOf } from './Shelves';
import { noteProgress, type Shelves, tell, useLibrary, useShelves } from './store';

function Open({ model, shelved, form }: { model: Shelves; shelved: Shelved; form: boolean }) {
  const { item, now } = shelved;
  const p = item.payload;
  return (
    <div className="stack tight">
      <button
        type="button"
        className="entry-name"
        onClick={() => model.jump({ pluginId: 'library', id: item.id })}
      >
        <strong dir="auto">{p.title}</strong>
        <small>{placeWords({ ...p, ...now }, now.progress)}</small>
      </button>
      <Far {...shelved} />
      {form && model.mayRead(item) && (
        <PlaceForm
          item={item}
          now={now}
          save={(to) => void tell(noteProgress(model.ctx, item, to, { past: model.pastOf(item) }))}
        />
      )}
    </div>
  );
}
function Year({ model }: { model: Shelves }) {
  const { today, works } = model;
  const year = today.slice(0, 4);
  // A dashboard holds only what is open now. A count made from that would be wrong.
  if (!model.whole)
    return (
      <p className="quiet">
        This year’s shelf appears once you have opened Library on this device.
      </p>
    );
  const rows = works
    .filter(({ now }) => now.status === 'Finished' && endOf(now).startsWith(year))
    .sort((a, b) => endOf(b.now).localeCompare(endOf(a.now)));
  return (
    <Shelf
      label={`Finished in ${year}`}
      finding={rows.length ? `${count(rows.length, 'work')} this year.` : undefined}
      need={rows.length ? undefined : 'The first work you finish this year stands here.'}
      phone="Shelf"
      table={false}
      most={24}
      spines={rows.map((s) => spineOf(s, today))}
      open={(id) => model.jump({ pluginId: 'library', id })}
    />
  );
}
function Frame({ model, size }: { model: Shelves; size: string }) {
  const reading = model.works
    .filter((s) => s.now.status === 'In Progress')
    .sort((a, b) => byLastRead(a.item, b.item))
    .slice(0, size === '2x2' ? glance : 1);
  const wide = size.startsWith('4x');
  return (
    <div className="widget stack">
      <span className="eyebrow">Library</span>
      <h2>{wide ? 'This year’s shelf' : 'On your bedside table'}</h2>
      {wide ? (
        <Year model={model} />
      ) : reading.length ? (
        reading.map((s, i) => (
          <Open key={s.item.id} model={model} shelved={s} form={i === 0 && size !== '1x1'} />
        ))
      ) : (
        <p className="quiet">
          {model.ready ? 'Nothing is open right now.' : 'Still arriving on this device.'}
        </p>
      )}
      <Action onClick={() => model.navigate('/p/library')}>Open library</Action>
    </div>
  );
}
/** In Mine a work itself knows its place. In a circle only the log says how far each person is. */
const Own = ({ size }: { size: string }) => <Frame model={useShelves()} size={size} />;
const Ours = ({ size }: { size: string }) => <Frame model={useLibrary()} size={size} />;

export function Widget({ size = '2x1' }: { size?: string }) {
  const { space } = useSpace();
  return space.circle ? <Ours size={size} /> : <Own size={size} />;
}
