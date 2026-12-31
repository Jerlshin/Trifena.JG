import { type LocalDateString as Day, isValidLocalDate } from '@shared/dates/localDate';
import type { Spine } from '../../design-system/Shelf';
import { dateWords, endOf, formatOf, lengthWords, type Shelved, type Standing } from './engine';

export const endWords = (now: Standing, today: Day) => {
  const end = endOf(now);
  if (end.length === 10 && isValidLocalDate(end)) return `finished ${dateWords(end, today)}`;
  return end ? `finished in ${end}` : 'finished';
};
export const spineOf = ({ item: { id, payload: p }, now }: Shelved, today: Day): Spine => ({
  id,
  title: p.title,
  by: p.creator || undefined,
  format: formatOf(p),
  ...(p.unit === 'pages' ? { length: p.total || null } : { size: lengthWords(p) }),
  words: [endWords(now, today), now.rating && `${now.rating} of 5 stars`]
    .filter(Boolean)
    .join(', '),
});
