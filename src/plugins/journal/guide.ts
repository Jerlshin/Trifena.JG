import type { Guide } from '@core/plugins/types';

const never =
  'Only you, always. No other account can open these pages, and no setting changes that.';
export default {
  room: {
    what: 'A page for each day. A tap for how you feel is enough, a few words are plenty, and an empty day is fine.',
    why: 'What you write down stops going round in your head.',
    well: [
      'Add several moments to one day. Mornings and evenings rarely feel the same.',
      ['Week and Year', 'read your days back to you.'],
      'Questions, words for feelings and help for a heavy day can all be made your own. They are behind the small menu above.',
      ['The cover', 'hides a page from someone looking over your shoulder. It is not a lock.'],
    ],
    seen: never,
  },
  feeling: {
    what: 'The words are sorted by two things: how much energy a feeling has, and whether it feels good.',
    why: 'Naming a feeling makes it a little easier to hold.',
    well: [
      'Find the group first and the word after. Several can be true at once.',
      'No group is the right one to be in.',
      'Your own words can join them, in the small menu of the Journal.',
      'After some weeks, Year shows which feelings came back.',
    ],
    seen: never,
  },
  question: {
    what: 'One question a day for the whole circle. Everyone writes on their own, and the answers open to you once yours is in.',
    why: 'So nobody waits to see what the other says first.',
    well: [
      'Answer in a line or two. It is a beginning, and the talking comes after.',
      'You can set a question of your own for a day ahead.',
      'Your private journal is somewhere else entirely. It stays in Mine.',
    ],
    seen: ({ name }) =>
      `People in ${name} who have answered too. Until then they see only that you wrote something.`,
  },
} satisfies Guide;
