import { useSpace } from '@core/connections/Spaces';
import { parseEntityUri } from '@core/links/types';
import type { DateRange } from '@core/plugins/types';
import { assertLocalDate } from '@shared/dates/localDate';
import { Action, Skeleton } from '../../design-system/Primitives';
import { Sheet } from '../../design-system/Surface';
import { Uncounted } from './Glance';
import { eventsIn, flat, useRooms } from './rooms';
import { shortDay, stretch } from './words';

/** A figure and the room and days it was made from. */
export interface Source {
  room: string;
  /** Names the figure, such as "Sleep". */
  title: string;
  range: DateRange;
}
const most = 60;
/** The records behind a figure, each one a way into its own room. */
export function Behind({ source, close }: { source: Source; close: () => void }) {
  const { registry, jump, navigate } = useSpace();
  const { room, title, range } = source;
  const manifest = registry.getById(room);
  const { report } = useRooms(
    `behind ${room} ${range.startDate} ${range.endDate}`,
    async (hand) => {
      const told = await eventsIn(hand, range, (r) => r.id === room);
      return { ...told, value: flat(told) };
    },
  );
  const [from, to] = [assertLocalDate(range.startDate), assertLocalDate(range.endDate)];
  const rows = [...(report?.value ?? [])].sort((a, b) => b.date.localeCompare(a.date));
  const go = (perform: () => void) => () => {
    close();
    perform();
  };
  return (
    <Sheet title={title} close={close}>
      <p className="quiet">
        {manifest?.displayName}, {from === to ? shortDay(from) : stretch(from, to)}
      </p>
      {!report ? (
        <Skeleton shape="ledger" label="Finding the records…" />
      ) : (
        <>
          <ul className="entries">
            {rows.slice(0, most).map((e) => {
              const target = parseEntityUri(e.uri);
              const single = target && ['item', 'items'].includes(target.entityType);
              return (
                <li key={e.id} className="entry">
                  <button
                    type="button"
                    className="entry-name"
                    onClick={go(() => (single ? jump(target) : navigate(e.routePath)))}
                  >
                    <strong>{e.title}</strong>
                    {e.subtitle && <small>{e.subtitle}</small>}
                  </button>
                  <span className="amount">{shortDay(assertLocalDate(e.date))}</span>
                </li>
              );
            })}
          </ul>
          {rows.length > most && (
            <p className="quiet">
              The latest {most} of {rows.length}.
            </p>
          )}
          {!rows.length && !report.missing.length && (
            <p className="quiet">Nothing is listed for these days.</p>
          )}
          <Uncounted missing={report.missing} />
        </>
      )}
      <div className="sheet-actions">
        <Action onClick={go(() => navigate(manifest?.routes[0]?.path ?? '/'))}>
          Open {manifest?.displayName ?? 'the room'}
        </Action>
      </div>
    </Sheet>
  );
}
