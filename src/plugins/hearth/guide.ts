import type { Guide } from '@core/plugins/types';

export default {
  room: {
    what: 'The list on the fridge, the meals of the week, and what someone would love to get.',
    well: [
      'Write several things at once: “milk, 6 eggs, basil”. They sort themselves by shelf.',
      'Put the shelves in the order of your shop. That order is yours alone.',
      'Meals and wishes have a page of their own. Each of them can be turned off.',
    ],
  },
  meals: {
    what: 'A week of meals on real days, and the recipes behind them.',
    well: [
      'Plan three or four dinners and leave the rest open. Leftovers need a place too.',
      'What a recipe needs can go on the list. What you always have stays off it, unless you tick it.',
      ({ on }) =>
        on('cook') ? 'While you cook, the steps come one at a time, in large type.' : '',
      'What you cooked is kept with its day, for the evening when nobody has an idea.',
    ],
  },
  usuals: {
    what: 'Things you buy again and again, offered when it is about time.',
    well: [
      'It learns from what you tick off. After three times it knows the rhythm.',
      'The cross stops offering something. You can bring it back below.',
    ],
  },
  wishes: {
    what: ({ where }) =>
      where === 'circle'
        ? 'Someone in the circle can take care of a wish in secret. The person it is for learns nothing about it before the day the giver picks.'
        : 'Wishes for yourself or for others. In a circle, somebody can take care of one in secret.',
    why: 'So that nobody gives the same thing twice, and the surprise stays one.',
    well: [
      'Add a link, a size or a colour. It saves the others from asking.',
      ({ where }) =>
        where === 'circle'
          ? 'If you wrote a wish down for someone else, you are not told either. So no answer gives it away.'
          : '',
      ({ where }) =>
        where === 'circle'
          ? 'Taking one needs a connection, so that two people never buy it at once.'
          : '',
    ],
    seen: ({ where, name }) =>
      where === 'circle'
        ? `Everyone in ${name} who may open this room sees the wishes. Who takes care of one is kept from the person it is for until that day, by the server and not only by this page.`
        : where === 'mine'
          ? 'Only you, until you share one. A surprise needs a circle.'
          : `${name} opened these to you.`,
  },
} satisfies Guide;
