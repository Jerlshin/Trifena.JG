import { base, change } from '@core/data/documents';
import type { Item } from '@core/data/items';
import type { Reference } from '@core/links/types';
import type { LocalDateString as Day } from '@shared/dates/localDate';
import type { BaseDocument } from '@shared/schemas/base';

export const moods = ['Rough', 'Low', 'Steady', 'Good', 'Bright'] as const;
export const energies = ['Empty', 'Low', 'Enough', 'Good', 'Full'] as const;
export const emotionQuadrants: Record<string, readonly string[]> = {
  'Bright & energized': ['hopeful', 'proud', 'curious', 'inspired', 'playful'],
  'Calm & grounded': ['grateful', 'calm', 'loved', 'content', 'peaceful'],
  'Tender & low': ['tired', 'lonely', 'sad', 'drained', 'reflective'],
  'Tense & stretched': ['stressed', 'anxious', 'restless', 'overwhelmed', 'frustrated'],
};
export const feelings = [
  'grateful',
  'calm',
  'hopeful',
  'loved',
  'proud',
  'curious',
  'tired',
  'stressed',
  'lonely',
  'anxious',
  'sad',
  'restless',
];
interface Page {
  title: string;
  body: string;
  /** YYYY-MM, so a month can be read with one query. */
  month: string;
  day: Day;
  tags: string[];
  links: Reference[];
  activity: Record<string, number>;
  conflictOf?: string;
}
export interface DayPage extends Page {
  kind: 'day';
  /** 1 to 5, or 0 before anything is chosen. */
  mood: number;
  energy: number;
  line: string;
  gratitude: string[];
}
export interface WeekPage extends Page {
  kind: 'week';
  answers: string[];
}
export type Entry = DayPage | WeekPage;
export interface Moods extends BaseDocument {
  marks: Record<string, { mood: number; energy: number }>;
}
export const weekQuestions = [
  'What gave you life this week?',
  'What felt heavy, and what did you learn from it?',
  'What matters most in the week ahead?',
];
/** Revision 0 marks a page nobody has written yet, so the first save creates it safely. */
function blank<T extends Entry>(uid: string, id: string, payload: T): Item<T> {
  return { ...base(id), revision: 0, author: uid, shared: false, cap: 'full_edit', payload };
}
export function blankDay(uid: string, day: Day): Item<DayPage> {
  return blank(uid, day, {
    kind: 'day',
    title: `Journal ${day}`,
    body: '',
    month: day.slice(0, 7),
    day,
    tags: [],
    links: [],
    activity: { [day]: 1 },
    mood: 0,
    energy: 0,
    line: '',
    gratitude: ['', '', ''],
  });
}
export function blankWeek(uid: string, monday: Day): Item<WeekPage> {
  return blank(uid, `w_${monday}`, {
    kind: 'week',
    title: `Week of ${monday}`,
    body: '',
    month: monday.slice(0, 7),
    day: monday,
    tags: [],
    links: [],
    activity: {},
    answers: ['', '', ''],
  });
}
/** A month of moods in one small document: the calendar and trends read this, never the entries. */
export function moodIndex(path: string, item: Item<{ title: string; body: string }>) {
  const p = item.payload as unknown as Entry;
  if (p.kind !== 'day' || p.conflictOf || !path.startsWith('users/')) return [];
  const month: Moods = {
    ...base(p.month),
    marks: { [p.day]: { mood: p.mood, energy: p.energy } },
  };
  const root = path.split('/').slice(0, 2).join('/');
  return [{ ...change(`${root}/journalRollups`, month), mergeKey: p.day }];
}

const deck = [
  'What small thing today made you feel cared for?',
  'What did you notice about me this week that I may have missed?',
  'What are you looking forward to, however small?',
  'What is one ordinary moment of ours you want to remember?',
  'When did you feel most like yourself lately?',
  'What has been taking up more space in your head than it deserves?',
  'What would make this weekend feel restful?',
  'Which song, film or book has stayed with you lately, and why?',
  'What is something you would like us to learn together?',
  'What did someone do for you this month that you have not thanked them for yet?',
  'If tomorrow had one free hour in it, how would you spend it?',
  'What are you proud of that you have not said out loud?',
  'What place would you take us back to?',
  'What is a small habit of mine that makes your day better?',
  'What would you like more of in the next month?',
  'What would you like less of in the next month?',
  'What were you worried about a year ago that turned out fine?',
  'What made you laugh recently?',
  'Which meal of ours deserves to become a tradition?',
  'What is something you have changed your mind about?',
  'When do you find it easiest to talk to me?',
  'What is one thing I could take off your plate this week?',
  'What did you need today that you did not ask for?',
  'What are you grateful for that money cannot buy?',
  'Which part of the day do you guard most carefully?',
  'What childhood memory came back to you lately?',
  'What does a good ending to the day look like for you?',
  'What is a risk you are glad you took?',
  'What advice would you give yourself from last winter?',
  'What is something beautiful you saw this week?',
  'Where do you feel most at peace?',
  'What is a question you wish people asked you more often?',
  'What are we doing well at the moment?',
  'What tradition would you like us to begin?',
  'What do you admire in someone you met recently?',
  'What helps you most when you are overwhelmed?',
  'What was the best conversation you had this month?',
  'What would you do differently if nobody were watching?',
  'What is one hope you have for us this year?',
  'What have you forgiven, or would you like to?',
  'Which of your plans excites you most right now?',
  'What did you enjoy as a child that you could enjoy again?',
  'What does being supported look like for you this week?',
  'What made today different from yesterday?',
  'What is something you would like to finish, and what is in the way?',
  'Which person do you want to call, and what would you say?',
  'What have you learned about yourself this season?',
  'What do you want to be remembered for by the people closest to you?',
  'What is the kindest thing you did this week?',
  'What would you put in a time capsule from this month?',
];
/** The same question for everyone in a circle on a given day, without storing or fetching one. */
export function questionFor(circle: string, day: Day) {
  let hash = 0;
  for (const char of circle) hash = (Math.imul(hash, 31) + char.charCodeAt(0)) >>> 0;
  const number = Math.floor(Date.parse(`${day}T00:00:00Z`) / 86_400_000);
  // Steps through the whole deck before repeating. 21 shares no factor with the deck's length of 50.
  return deck[(hash + number * 21) % deck.length] ?? '';
}
export interface Prompt extends BaseDocument {
  author: string;
  question: string;
}
export interface Answer extends BaseDocument {
  prompt: string;
  author: string;
  question: string;
  body: string;
}
/** Says that someone has answered, and nothing about what they wrote. */
export interface Receipt extends BaseDocument {
  prompt: string;
  author: string;
  question: string;
}
export const answerId = (prompt: string, uid: string) => `${prompt}_${uid}`;
export function answering(
  root: string,
  uid: string,
  prompt: string,
  question: string,
  text: string,
) {
  const id = answerId(prompt, uid);
  const answer: Answer = { ...base(id), prompt, author: uid, question, body: text };
  const receipt: Receipt = { ...base(id), prompt, author: uid, question };
  return [change(`${root}/answers`, answer), change(`${root}/receipts`, receipt)];
}
