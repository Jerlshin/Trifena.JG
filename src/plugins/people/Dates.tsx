import { download } from '@core/backup/download';
import { useShellStore } from '@core/state/shellStore';
import { type LocalDateString as Day, formatLocalDate as format } from '@shared/dates/localDate';
import { Action } from '../../design-system/Primitives';
import { calendarOf, coming, dateTitle, dateWords, longDay } from './engine';
import type { Friends } from './store';
import { YearOfDates } from './Year';

export function Dates({ model, open }: { model: Friends; open: (id: string) => void }) {
  const { today } = model;
  const rows = model.friends.map((f) => f.item);
  const list = coming(rows, today, model.on('remembrance'));
  const months = [...new Set(list.map((c) => c.on.slice(0, 7)))];
  async function save() {
    const { pushToast } = useShellStore.getState();
    try {
      const { buildCalendar } = await import('@shared/calendar');
      const events = calendarOf(rows, today, model.on('remembrance'));
      const file = buildCalendar(events, { name: 'Birthdays and dates', stamp: new Date() });
      download('people-dates.ics', file, 'text/calendar');
    } catch {
      pushToast({ message: 'The calendar could not be made. Please try again.', tone: 'warning' });
    }
  }
  if (!list.length)
    return (
      <p className="quiet">
        No dates yet. Open someone and choose Edit to add a birthday. A year is not needed.
      </p>
    );
  return (
    <>
      <YearOfDates rows={rows} today={today} open={open} />
      <div>
        {months.map((month) => (
          <section className="chapter" key={month} aria-label={month}>
            <h2>{format(`${month}-01` as Day, undefined, { month: 'long', year: 'numeric' })}</h2>
            <div className="entries">
              {list
                .filter((c) => c.on.startsWith(month))
                .map((c) => (
                  <div
                    className="entry people-date-line"
                    key={`${c.person.id} ${c.id}`}
                    data-quiet={c.kind === 'quiet'}
                  >
                    <span className="date-number" aria-hidden="true">
                      {Number(c.on.slice(8))}
                    </span>
                    <button type="button" className="entry-name" onClick={() => open(c.person.id)}>
                      <strong>{dateTitle(c, c.person.payload.title)}</strong>
                      <small>
                        <span className="sr-only">{longDay(c.on)}, </span>
                        {dateWords(c)}
                      </small>
                    </button>
                  </div>
                ))}
            </div>
          </section>
        ))}
      </div>
      <div className="line">
        <Action onClick={() => void save()}>Save as calendar file</Action>
        <span className="quiet grow">
          Your calendar can ring for these. Trifena itself does not.
        </span>
      </div>
    </>
  );
}
