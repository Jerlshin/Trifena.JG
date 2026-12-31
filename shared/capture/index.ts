/**
 * One grammar for everything that is typed, so "tomorrow 5pm" means the same in every room.
 *
 * Each reader finds one kind of piece and says where it stands. None of them changes the text or
 * throws away what it does not understand. A module picks the readers it needs and takes the pieces
 * out with `without`. Links, tags and people are invisible to the other readers.
 */
export { type Clock, findClock, findClocks, findDistance, findHours, findSpan } from './clock.js';
export { type DayOptions, findDay, findDays } from './day.js';
export {
  findArea,
  findLinks,
  findPeople,
  findPriority,
  findTags,
  type Priority,
} from './marks.js';
export { findMoney, type MoneyFound } from './money.js';
export { findQuantity, type Quantity, splitList } from './quantity.js';
export { findRepeat, type RepeatFound } from './repeat.js';
export { type Found, guard, without } from './text.js';
