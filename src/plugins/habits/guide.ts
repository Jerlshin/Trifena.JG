import type { Guide } from '@core/plugins/types';

export default {
  room: {
    what: ({ where }) =>
      where === 'circle'
        ? 'Habits you keep as a circle. Everyone checks in for themselves, and the days you all kept show up under Together.'
        : 'Small things you want to return to. One tap keeps the day, and each habit grows a picture of how it is going.',
    why: 'It measures how strong a habit has become, and not how long you went without a mistake.',
    well: [
      'Begin with two or three. Add the next one when they feel easy.',
      'Tie a habit to something you already do, such as “after coffee”.',
      ({ touch }) =>
        touch
          ? 'Hold a habit to write an amount, a note or a rest day.'
          : 'In the matrix, arrows move, X keeps a day and R rests it.',
    ],
    seen: ({ where, name }) =>
      where === 'mine'
        ? 'Only you. A habit has to be marked before it counts in totals you share.'
        : where === 'circle'
          ? `People in ${name} see the habits and how many each person kept. What someone writes beside a check-in stays with that person.`
          : `${name} opened this to you. You see what they marked, and nothing else.`,
  },
  together: {
    what: 'A day is full when everyone who had something planned did it. Nobody waits for a person who is resting.',
    why: 'It is about the days you share, and not about who did more.',
    well: [
      'Plan few habits together. One that everybody can keep is worth more than five.',
      'You can send each other one cheer a day.',
    ],
    seen: ({ name }) =>
      `People in ${name} see how many each person kept. Notes and reasons stay with whoever wrote them.`,
  },
  strength: {
    what: 'A number from 0 to 100 for how well a habit has settled. It climbs with every day you keep and sinks slowly when you do not.',
    why: 'A run falls back to zero after one bad day. Strength does not: a missed day costs a strong habit about five points.',
    well: [
      'Watch the direction over some weeks. A single day says little.',
      'It needs a week of days before it shows, and four weeks for a pattern.',
    ],
  },
  rest: {
    what: 'A break holds a habit still. Its days count neither for nor against, and your run goes on afterwards.',
    why: 'Being ill or away is not the same as giving up.',
    well: [
      'For a single day, a rest day is enough. On Home it is called Grace.',
      'Give the break a last day, and the habit comes back by itself.',
      'Resting often from the same habit? Then it may be planned too often.',
    ],
  },
  kinds: {
    what: 'There are four kinds. Did it or did not, an amount to reach, a limit to stay under, or a routine with steps.',
    well: [
      [
        'An amount',
        'can have a smaller one for days when you have little left. That still counts.',
      ],
      ['A limit', 'is kept as long as you stay under it, so a quiet day is a good day.'],
      ['A new schedule', 'counts from today. The days behind you stay as they were.'],
    ],
  },
} satisfies Guide;
