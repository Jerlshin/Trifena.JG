import type { Guide } from '@core/plugins/types';

export default {
  room: {
    what: ({ where }) =>
      where === 'circle'
        ? 'Notebooks you write in together. If two people change the same note at once, both versions are kept.'
        : 'Your notebooks. Write first and sort later: folders, tags and links can wait.',
    well: [
      ['Today’s note', 'gives every day a page of its own.'],
      'Write [[ to link to another note while you type.',
      'Everything is saved as you write. Earlier versions are behind “More about this note”.',
      'If a note was changed in two places, you see both texts side by side and nothing is lost.',
    ],
  },
  links: {
    what: 'The notes this one points to, and the notes that point here. Two square brackets, [[, make a link.',
    why: 'You rarely remember where you wrote something down. You do remember what it had to do with.',
    well: [
      'You can link to a note that does not exist yet. It is made when you follow the link.',
      'If you rename a note, Trifena offers to update the words in the others.',
      ['Also called', 'lets one note answer to several words, such as Mum and Mother.'],
    ],
  },
  capsule: {
    what: 'A letter to later. Seal a note until a day you choose, and its words are put away until then. The title stays, so you know it is there.',
    why: 'Some things are better read by the person you will be.',
    well: [
      'Search does not find sealed words, and earlier versions of the note are cleared.',
      'You cannot change it while it is sealed. Read it once more first.',
      'A birthday, a move or the end of a school year is a good day to open one.',
    ],
    seen: ({ where, name }) =>
      where === 'mine'
        ? 'Only you. It is a promise to yourself and not a lock: a full backup still holds the words.'
        : `Until the day comes, the server opens it for nobody else in ${name}. They see only the title and the day.`,
  },
} satisfies Guide;
