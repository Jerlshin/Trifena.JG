import type { Guide } from '@core/plugins/types';

const never =
  'Only you, always. What you note about your body can never be shared, in no space and with nobody.';
export default {
  room: {
    what: 'Sleep, water, movement and how you feel, in a few taps. Turn on only the parts you want to know about.',
    why: 'It tells you what is usual for you, and never what you should be.',
    well: [
      'Your usual night shows after seven nights.',
      'A missing day is unknown. It is never counted as nothing.',
      'Name your own cups, movements and factors in the small menu above.',
    ],
    seen: never,
  },
  care: {
    what: 'What you take or do for your body, and when. One tap notes a dose with its time.',
    why: 'It is a notebook and not a medical device. It does not remind you of a dose, and it gives no advice.',
    well: [
      'A dose you forgot to note can still be written down later, with the time it really was.',
      'Say how much you have left, and you see when it runs out.',
    ],
    seen: never,
  },
  compare: {
    what: 'Days with something beside days without it: sleep after coffee, pain after a walk.',
    why: 'It shows what went together. It cannot say what caused it.',
    well: [
      'Tick a factor on the days it applies, for some weeks.',
      'It stays silent until there are enough days on both sides.',
    ],
    seen: never,
  },
  cycle: {
    what: 'The days you noted and how long past cycles were. Nothing is predicted here.',
    why: 'A guess about your body could be wrong in a way that matters.',
    seen: never,
  },
  doctor: {
    what: 'One page with the numbers, doses and lines you choose, for the time you choose.',
    well: [
      'Leave out what is not needed. Only what you pick is printed.',
      'A short line about what changed, and when, is often the most useful thing on it.',
    ],
    seen: 'Only you, until you print or save it. Trifena sends it nowhere.',
  },
} satisfies Guide;
