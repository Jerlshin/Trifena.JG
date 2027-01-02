import type { Guide } from '@core/plugins/types';

export default {
  room: {
    what: ({ where }) =>
      where === 'circle'
        ? 'What you spend together, and who still owes whom. It knows nothing about anyone’s own ledger.'
        : 'Your wallets, what comes in and what goes out. Most of it takes one line: “14.50 ramen #food”.',
    well: [
      ({ where }) =>
        where === 'circle'
          ? 'Say who paid and how it is shared. Uneven shares always add up to the cent.'
          : 'Add your income and bills once. Then Money can say what is left until payday.',
      'An entry that was posted is never rewritten. Correct it or undo it, and both records stay.',
      'The eye above hides all amounts while someone is beside you.',
    ],
  },
  month: {
    what: 'What came in, what went out and what stayed, in one month. Every entry counts at the rate of its own day.',
    well: [
      'Choose an earlier month to compare. “Pace” shows whether this one runs ahead of the last.',
      'Moving money between your own wallets is neither income nor spending.',
    ],
  },
  rates: {
    what: 'Every entry keeps the currency on the receipt and the rate of its day. Your totals add them up in your own currency.',
    why: 'A coffee in Tokyo cost what it cost then. It should not change when the rate does.',
    well: [
      'If your bank charged a different amount, type that one. Trifena works the rate out.',
      'Without a saved rate for a day you can enter your own.',
      'Net worth is the exception. It uses the rate of today, because that is what you have today.',
    ],
  },
  trips: {
    what: 'Entries with the same tag, added up over all years. Write #lisbon on everything that belongs to the trip, and here is what it cost.',
    well: [
      'Any tag works: a wedding, a renovation, the dog.',
      'A budget can follow a tag, so a trip has an envelope of its own.',
      'In Travel, a trip with the same tag shows what was spent beside what was planned.',
    ],
  },
  budgets: {
    what: 'An envelope for a category, a group or a tag. It says what is left, and about how much that is for each day.',
    well: [
      ['Carry over', 'takes what you did not spend into the next month.'],
      'Going over never becomes a debt to yourself. The next month starts fresh.',
      'Start with the two or three things you wonder about. A plan for everything is soon given up.',
    ],
  },
  ahead: {
    what: 'The same money from further away: the next 90 days, what you own over time, and how long it would last.',
    well: [
      [
        'The next 90 days',
        'needs your bills and your income. It is a likely course, and no promise.',
      ],
      ['Net worth', 'adds all wallets at the rates of each day.'],
      ['Months of cover', 'says how long bank and cash would carry a usual month.'],
    ],
  },
  splits: {
    what: 'The fewest payments that bring everyone back to even. It counts everything that was ever shared here.',
    why: 'Five small debts in a circle often come down to one transfer.',
    well: [
      'Pay each other the way you always do. Then note it here, so the circle knows.',
      'You can also add the payment to your own ledger. That happens only when you ask for it.',
    ],
  },
  repeats: {
    what: 'Rent, subscriptions and salary with the day they fall on. Pay one with a tap, and the entry writes itself.',
    well: [
      'When Trifena sees something come back, it offers to track it. You decide.',
      'If the price changes, the old one stays in the history.',
      'The sum for a year is often a better reason to cancel than the sum for a month.',
    ],
  },
  books: {
    what: 'This adds up every entry from the beginning and compares the result with each balance.',
    why: 'You should never have to take a total on trust.',
    well: ['Once in a while is enough. If something is off, it says which wallet and by how much.'],
  },
} satisfies Guide;
