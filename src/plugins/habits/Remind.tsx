import { download } from '@core/backup/download';
import { useShellStore } from '@core/state/shellStore';
import { useState } from 'react';
import { Action } from '../../design-system/Primitives';
import { Sheet } from '../../design-system/Surface';
import { anchorOf, type Entry } from './engine';
import { reminders } from './reminders';
import type { Model } from './useHabits';

const usual = { Morning: '07:30', Afternoon: '14:00', Evening: '20:00', Anytime: '12:00' } as const;
/** A repeating entry for the person's own calendar, which is the one that will remind them. */
export function Remind({ model, h, close }: { model: Model; h: Entry; close: () => void }) {
  const [time, at] = useState<string>(usual[anchorOf(h)]);
  const { pushToast } = useShellStore.getState();
  async function make() {
    try {
      const { buildCalendar } = await import('@shared/calendar');
      const events = reminders([h], model.today, time, model.profile.timezone);
      if (!events.length)
        return pushToast({
          message: 'It is on a break without an end, so there is no day to put into a calendar.',
          tone: 'warning',
        });
      const file = buildCalendar(events, { name: h.payload.title, stamp: new Date() });
      download('habit.ics', file, 'text/calendar');
      close();
    } catch {
      pushToast({ message: 'The calendar could not be made. Please try again.', tone: 'warning' });
    }
  }
  return (
    <Sheet title="Put it in your calendar" close={close}>
      <p className="quiet">
        Trifena sends no reminders. This makes a file with one repeating entry for “
        {h.payload.title}”. Open it with your calendar, which can remind you.
      </p>
      <label className="field">
        Time
        <input type="time" value={time} onChange={(e) => at(e.target.value)} />
      </label>
      <p className="quiet">
        A later change of the habit does not reach your calendar. Make the file again then.
      </p>
      <div className="sheet-actions">
        <Action tone="primary" disabled={!time} onClick={() => void make()}>
          Make the calendar file
        </Action>
      </div>
    </Sheet>
  );
}
