import { useSpace } from '@core/connections/Spaces';
import { Crest } from '../../design-system/Crest';
import { Action } from '../../design-system/Primitives';
import {
  coming,
  dateTitle,
  dateWords,
  initials,
  longDay,
  relationships,
  warmthWords,
} from './engine';
import { byName, type Friend, type Friends, useFriends, usePeople } from './store';
import { YearOfDates } from './Year';

/** Whoever comes next: due already first, then by the day. */
function next(model: Friends): Friend[] {
  const left = (f: Friend) => f.now.left ?? Number.POSITIVE_INFINITY;
  return model.on('warmth')
    ? model.friends
        .filter((f) => f.now.left !== undefined && f.now.since !== 0)
        .sort((a, b) => left(a) - left(b) || byName(a, b))
    : [];
}
function Portrait({ friend }: { friend: Friend }) {
  const { title, relationship } = friend.item.payload;
  const { since } = friend.now;
  return (
    <span
      className="portrait"
      data-group={relationships.indexOf(relationship)}
      data-recent={since !== null && since <= 7}
      aria-hidden="true"
    >
      {initials(title)}
    </span>
  );
}
function Hello({ model, friend }: { model: Friends; friend: Friend }) {
  const { title } = friend.item.payload;
  const { left = 0, since } = friend.now;
  return (
    <div className="hello">
      <Portrait friend={friend} />
      <button
        type="button"
        className="entry-name"
        onClick={() => model.jump({ pluginId: 'people', id: friend.item.id })}
      >
        <strong>{left <= 0 ? `${title} would enjoy a hello` : title}</strong>
        <small>
          {since === null && left <= 0 ? 'No contact noted yet' : warmthWords(friend.now, longDay)}
        </small>
      </button>
      {model.canNote(friend) && since !== 0 && (
        <Action
          tone="tonal"
          aria-label={`Spoke today with ${title}`}
          onClick={() => model.note(friend, { day: model.today })}
        >
          Spoke today
        </Action>
      )}
    </div>
  );
}
function Face({ model, size }: { model: Friends; size: string }) {
  const { friends, today, whole } = model;
  const open = (id: string) => model.jump({ pluginId: 'people', id });
  const people = next(model);
  const large = size === '2x2' || size === '4x2';
  const shown = people.slice(0, large ? 3 : 1);
  // Those who come after them look over their shoulder.
  const beside = size === '2x1' ? people.slice(1, 5) : [];
  const rows = friends.map((f) => f.item);
  const dates = coming(rows, today, model.on('remembrance'));
  // Quiet days are there on their day. Before it nothing leads up to them.
  const near = dates.filter((d) => (d.kind === 'quiet' ? d.in === 0 : d.in <= 30));
  const year = size.startsWith('4x');
  if (!friends.length)
    return (
      <p className="quiet">
        {model.ready
          ? 'Who would you like to stay close to? Three names are enough to begin.'
          : 'Still arriving on this device.'}
      </p>
    );
  if (year)
    return whole ? (
      <YearOfDates rows={rows} today={today} open={open} table={false} />
    ) : (
      <>
        <ul>
          {near.slice(0, 3).map((d) => (
            <li key={`${d.person.id} ${d.id}`}>
              {dateTitle(d, d.person.payload.title)} · {dateWords(d)}
            </li>
          ))}
        </ul>
        <p className="quiet">The whole year appears once you have opened People on this device.</p>
      </>
    );
  return (
    <>
      {shown.length > 0 && (
        <div className="entries">
          {shown.map((f) => (
            <Hello key={f.item.id} model={model} friend={f} />
          ))}
        </div>
      )}
      {beside.length > 0 && (
        <ul className="company">
          {beside.map((f) => (
            <li key={f.item.id}>
              <button type="button" onClick={() => open(f.item.id)}>
                <Portrait friend={f} />
                <span>{f.item.payload.title}</span>
              </button>
            </li>
          ))}
        </ul>
      )}
      {(large || !shown.length) && near.length > 0 && (
        <div className="people-widget-dates">
          {near.slice(0, large ? 3 : 1).map((d) => (
            <p key={`${d.person.id} ${d.id}`} className="people-widget-date">
              <span>{dateTitle(d, d.person.payload.title)}</span>
              <span className="quiet">{dateWords(d)}</span>
            </p>
          ))}
        </div>
      )}
      {!shown.length && !near.length && (
        <p className="quiet">Nobody is waiting, and no date is near.</p>
      )}
    </>
  );
}
function Frame({ model, size }: { model: Friends; size: string }) {
  return (
    <div className="widget stack">
      <Crest
        kicker="People"
        title={size.startsWith('4x') ? 'A year of dates' : 'Stay close'}
        door="Open people"
        go={() => model.navigate('/p/people')}
      />
      <Face model={model} size={size} />
    </div>
  );
}
/** In Mine a page of someone knows its last contact. In a circle only the log says who it was. */
const Own = ({ size }: { size: string }) => <Frame model={useFriends()} size={size} />;
const Ours = ({ size }: { size: string }) => <Frame model={usePeople()} size={size} />;

export function Widget({ size = '2x1' }: { size?: string }) {
  const { space } = useSpace();
  return space.circle ? <Ours size={size} /> : <Own size={size} />;
}
