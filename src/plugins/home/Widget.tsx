import type { DashboardWidgetDefinition } from '@core/plugins/types';
import { Crest } from '../../design-system/Crest';
import { list, roomKey, warrantyEnds, warrantyWords } from './engine';
import { ChoreRow, nextOf } from './House';
import { type Model, useHome } from './model';
import { soonOf } from './rhythm';

/** As many as `dashboardQuery` in the manifest asks for. */
const brief = 6;

/** The rooms where something waits, the one that needs it most first. */
function roomsWaiting({ chores, rooms }: Pick<Model, 'chores' | 'rooms'>) {
  const ready = chores.filter((c) => c.ready);
  const keys = [...new Set(ready.map((c) => roomKey(c.item.payload.room)))];
  return keys.map((key) => ({
    key,
    name: rooms.find((r) => r.key === key)?.name ?? '',
    titles: ready
      .filter((c) => roomKey(c.item.payload.room) === key)
      .map((c) => c.item.payload.title),
  }));
}
export function Widget({ size = '2x1' }: { size?: DashboardWidgetDefinition['defaultSize'] }) {
  const model = useHome();
  const { chores, assets, items, whole, today } = model;
  // A dashboard holds the first few records only, so a count over them is the least there is.
  const more = !whole && items.length >= brief ? ' or more' : '';
  const rooms = roomsWaiting(model);
  const next = nextOf(model);
  const ending = assets.filter((a) => warrantyEnds(a.payload, today));
  const never = chores.filter((c) => c.left === undefined).length;
  // Records of earlier versions get their next day once. Until then one that waits may be missing.
  const dated = items.every((r) => r.payload.soon || !soonOf(r.payload, today));
  const count = (n: number, one: string) => `${n}${more} ${n === 1 && !more ? one : `${one}s`}`;
  const waiting = rooms.length
    ? `${count(rooms.length, 'room')} ready for care`
    : never
      ? `${count(never, 'chore')} not yet done`
      : whole
        ? 'Everything is cared for'
        : dated
          ? 'Nothing is due yet'
          : 'Around the house';
  const known = chores.length > 0;
  const wide = size === '4x1' || size === '4x2';
  const rows = { '1x1': 0, '2x1': 1, '2x2': 3, '4x1': 0, '4x2': 3 }[size];
  const title = !model.on('chores')
    ? 'What this home holds'
    : !known
      ? 'Care for your home'
      : rows === 1 && (next?.ready || never)
        ? 'Next around the house'
        : waiting;
  return (
    <div className="widget stack">
      <Crest
        kicker="Upkeep"
        title={title}
        door="Open upkeep"
        go={() => model.navigate('/p/home')}
      />
      {wide && rooms.length > 0 && (
        <ul className="rooms-waiting">
          {rooms.slice(0, 4).map((room) => (
            <li key={room.key}>
              <strong dir="auto">{room.name}</strong>
              <small dir="auto">{list(room.titles.slice(0, 2))}</small>
            </li>
          ))}
        </ul>
      )}
      {known && rows > 0 && (
        <div className="stem">
          {chores.slice(0, rows).map((care) => (
            <ChoreRow key={care.item.id} model={model} care={care} room />
          ))}
        </div>
      )}
      {!known && size !== '1x1' && model.on('chores') && (
        <p className="quiet">Write down what comes back, and see here what is next.</p>
      )}
      {size !== '1x1' &&
        ending.slice(0, 2).map((a) => (
          <p key={a.id} className="warranty-alert" dir="auto">
            {a.payload.title}: warranty until {warrantyWords(a.payload.warrantyUntil, today)}
          </p>
        ))}
    </div>
  );
}
