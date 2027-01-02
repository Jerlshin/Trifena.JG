import type { Guide } from '@core/plugins/types';

/** The instruments around the page. */
export default {
  horizon: {
    what: 'The Horizon Bar holds what is above every room: the space you are in, the light, Sanctuary and your settings. It leaves while you read or write, and comes back when you scroll up.',
    well: [
      ({ touch }) =>
        touch
          ? 'While it is away, tap the small ribbon in the top corner to bring it back.'
          : 'While it is away, press the small ribbon in the corner or Alt H.',
      ['Pin', 'keeps it in view on every page.'],
      ({ touch }) =>
        touch
          ? '“Keep the dock open” does the same for the bar below.'
          : 'Alt S opens Sanctuary, Alt A the Almanac and Alt V the room actions.',
    ],
  },
  sanctuary: {
    what: 'Sanctuary puts everything away but the page. In Notes, Scripture and Journal the lists and tools beside it rest as well.',
    why: 'Some pages deserve a room without a clock in it.',
    well: [
      ({ touch }) =>
        touch
          ? 'The small leaf in the corner brings everything back.'
          : 'Escape brings everything back. So does the small leaf, or the pointer at the top edge.',
    ],
  },
  almanac: {
    what: 'Every room that is open to you in this space, on one page. The dock only carries a few of them.',
    well: [
      ({ touch }) =>
        touch
          ? 'Unless you keep it open, the dock rests as a thin thread while you are in a room. Pull it up for the dock, and further for the Almanac.'
          : 'Unless you keep it open, the dock rests as a thin thread while you are in a room. Point at the lower edge or press Alt L for the dock, and Alt A for the Almanac.',
      'The dock takes its rooms from your Scene, then from your pins. Choose two pins in Settings or in Manage modules.',
      'Rooms you never visit can be turned off. Their records stay.',
    ],
    seen: ({ where, name }) =>
      where === 'mine'
        ? 'These are your own rooms.'
        : where === 'circle'
          ? `These are the rooms of ${name}, as far as your access goes.`
          : `These are the rooms ${name} opened to you.`,
  },
  dial: {
    what: 'The round button in the corner searches when you tap it, and opens into the actions of this room when you hold it.',
    well: [
      ({ touch }) =>
        touch
          ? 'Hold it, slide to an action and let go. It is one movement.'
          : 'Alt V opens it too. The wheel or the arrow keys turn it to further actions.',
      'Three actions show at a time. Turn the arc when there are more.',
      'If you hold your device in the left hand, the whole dial can move over.',
    ],
  },
  shelf: {
    what: 'Forms you left half finished wait here, just as you left them, with the cursor in the same field.',
    why: 'So you can look something up in another room without losing what you were writing.',
    well: [
      'It lasts until you close this tab or change the space.',
      'A label never shows what you wrote, only which room it is in.',
    ],
    seen: 'Only you, and only in this tab.',
  },
  scenes: {
    what: 'A Scene is a Home for one kind of moment, such as the morning or a trip. It changes what stands on your dashboard and in the dock. Your records stay where they are.',
    well: [
      'Start from a ready-made Scene and rearrange it. It stays yours from then on.',
      'Like how Home looks now? Give it a name below and it becomes a Scene.',
      ['All widgets', 'always brings back your full dashboard.'],
    ],
    seen: 'Only you. A Scene never changes who can see something.',
  },
  arrange: {
    what: 'Home in your own order. Move a widget, change its size, or let it go: the room behind it keeps everything.',
    well: [
      ({ touch }) =>
        touch
          ? 'Drag a widget by its handle, or use the arrows on it.'
          : 'Drag a widget by its handle, or use the arrows on it. From the keyboard, Space picks it up and the arrow keys move it.',
      'Phone, tablet and desktop each keep their own arrangement.',
      'A room with nothing in it waits below as a seed and takes its place once there is something to show.',
    ],
  },
  lowbattery: {
    what: 'For days with little left. The scenery rests, and today’s lists get shorter.',
    why: 'A day like that should not look like a day you failed.',
    well: [
      'Habits with a smaller amount for hard days count as done at that amount. You set it in each habit.',
      'It is for now only. The next visit starts as usual.',
    ],
  },
} satisfies Guide;
