import { useShellStore } from '@core/state/shellStore';
import type { Model, Row } from './useTime';

/** A calendar file with these entries and the days of a series that were changed one by one. */
export async function saveFile({ rows: all, today }: Model, rows: Row[], name: string) {
  const { exportEvents, withChanges } = await import('./calendar');
  const chosen = new Map(rows.flatMap((row) => withChanges(row, all)).map((row) => [row.id, row]));
  const text = exportEvents([...chosen.values()], name);
  const url = URL.createObjectURL(new Blob([text], { type: 'text/calendar;charset=utf-8' }));
  const a = document.createElement('a');
  a.href = url;
  const words = name
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 40);
  a.download = `${words || 'time'}-${today}.ics`;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
  const count = chosen.size;
  useShellStore.getState().pushToast({
    message: `${count} ${count === 1 ? 'entry' : 'entries'} saved to a calendar file`,
    tone: 'positive',
  });
}
