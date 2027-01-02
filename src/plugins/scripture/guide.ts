import type { Guide } from '@core/plugins/types';

export default {
  room: {
    what: 'A margin for your own Bible: verses you keep, a reading plan, verses to learn and the people you pray for.',
    why: 'Trifena holds no Bible text. You write the words yourself, from the translation you love.',
    well: [
      'Choose the 73 or the 66 books in the menu above, and name your translation.',
      'Give the address of your Bible app there too, and every passage opens in it.',
      'A reference with your own thought beside it is enough. The text can come later.',
    ],
  },
  plans: {
    what: 'A plan waits where you stopped. Miss a week, and the next portion is still the next one.',
    why: 'Nobody reads better for being behind.',
    well: [
      'Tick a portion when you have read it. A quick note for something else counts too.',
      'The record below fills in the chapters you have read, over all your plans.',
    ],
  },
  memory: {
    what: 'Verses you chose to learn come back after one day, then two, four, eight, and at last half a year.',
    why: 'A verse stays when you recall it just before it slips away.',
    well: [
      ({ touch }) =>
        touch
          ? 'Say it aloud before you look. Hidden words and first letters get you started.'
          : 'Say it aloud before you look. Hidden words and first letters get you started, and typing it is the hardest way.',
      ['Not yet', 'is an honest answer. The verse comes back tomorrow.'],
      'Practise as often as you like in between. It does not disturb the pauses.',
    ],
    seen: ({ where, name }) =>
      where === 'circle'
        ? `Everyone in ${name} who may open this room sees the verses. This page shows you only your own practice, but it is kept with the records of the circle. To keep it to yourself, learn the verse in Mine.`
        : where === 'mine'
          ? 'Only you, until you share a verse. Its record holds how often you practised it, though this page shows that to nobody else.'
          : `${name} opened these verses to you.`,
  },
  prayers: {
    what: 'The people and intentions you carry. Each can have a rhythm, a person and a few lines over time.',
    well: [
      'Write down when something was answered. Those are the pages you will want to read again.',
      'Keep it short. A name is enough.',
    ],
  },
} satisfies Guide;
