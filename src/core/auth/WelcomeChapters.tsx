import { paint } from '@core/theme/plates';
import type { ArtStyle } from '@core/theme/useTheme';
import {
  ArrowRight,
  BookHeart,
  Bookmark,
  BookOpen,
  ChartNoAxesCombined,
  Check,
  CircleCheck,
  Clock3,
  Compass,
  Feather,
  Flower2,
  Gift,
  Hammer,
  Home,
  LampDesk,
  Leaf,
  Lock,
  Mail,
  Map as MapIcon,
  MessagesSquare,
  NotebookPen,
  Plus,
  Route,
  ScrollText,
  Sprout,
  Sunrise,
  Target,
  Users,
  Wallet,
  Waves,
  Wrench,
} from 'lucide-react';
import { useState } from 'react';
import { Ring } from '../../design-system/Ring';
import { Switch } from '../../design-system/Switch';

// Fictional entries, kept only in this tree. No registry, profile, archive or connection access.
const scenes = [
  {
    name: 'Morning rhythm',
    art: Sunrise,
    rooms: [
      ['Habits', Sprout, 'A little each day'],
      ['Notes', NotebookPen, 'A thought to keep'],
      [
        'Body',
        Leaf,
        'How do you feel?',
        'Rested, after eight hours of sleep. A slow walk feels just right today.',
      ],
      [
        'Time',
        Clock3,
        'An hour to yourself',
        '7:00–8:00 am · Breakfast on the balcony, before the first call.',
      ],
    ],
  },
  {
    name: 'Quiet study',
    art: LampDesk,
    rooms: [
      [
        'Scripture',
        ScrollText,
        'The lilies of the field',
        'Matthew 6 · A place for your own verses, translation and reflections.',
      ],
      [
        'Journal',
        BookHeart,
        'Tuesday, after the rain',
        'Today I noticed the jasmine had climbed all the way to the window.',
      ],
      [
        'Library',
        Bookmark,
        'The Secret Garden',
        'Chapter 9 of 27 · A leaf between the pages to mark your place.',
      ],
      [
        'Tasks',
        CircleCheck,
        'Before the library closes',
        'Return the poetry collection and pick up a new notebook.',
      ],
    ],
  },
  {
    name: 'Home & travel',
    art: Compass,
    rooms: [
      [
        'Travel',
        MapIcon,
        'The coast by train',
        'Friday · 9:15 am departure. Two window seats, a short walk to the inn.',
      ],
      [
        'People',
        Users,
        'A birthday in May',
        'Send a postcard to Grandma from the little shop by the sea.',
      ],
      [
        'Upkeep',
        Wrench,
        'Before we leave',
        'Water the herbs on Thursday. The basil likes a little less.',
      ],
      [
        'Hearth',
        Home,
        'Our weekend basket',
        'Fresh bread, apricots and tea. One shopping list for both of us.',
      ],
    ],
  },
  {
    name: 'Calm finances',
    art: Wallet,
    rooms: [
      ['Money', Wallet, 'Our holiday fund', 'Three quarters saved for a week beside the sea.'],
      [
        'Goals',
        Target,
        'A summer by the sea',
        'Two milestones reached. One left to go, booking the train.',
      ],
      [
        'Insights',
        ChartNoAxesCombined,
        'Looking back at April',
        'You walked on 18 days. On 12 of those days, you wrote in your journal.',
      ],
      [
        'Decisions',
        Route,
        'Train or ferry?',
        'The train leaves earlier, but gives us a whole afternoon on the beach.',
      ],
    ],
  },
] as const;
const habits = ['Drink water', 'Walk by the river', 'Read a chapter'] as const;
const memories = [
  ['April', 'We started walking before breakfast.'],
  ['May', 'We put a little aside for a train ticket.'],
  ['June', 'The first page I wrote by the sea.'],
] as const;

function Rooms() {
  const [scene, choose] = useState<(typeof scenes)[number]>(scenes[0]);
  const [selected, open] = useState('Habits');
  const [steps, mark] = useState<string[]>([habits[0]]);
  const [note, write] = useState('');
  const [roomName, nameRoom] = useState('');
  const [story, read] = useState(false);
  const room = scene.rooms.find(([name]) => name === selected);
  const river = selected === 'The River';
  const forge = selected === 'Trifena Forge';
  return (
    <section id="modules" className="sanctuary" aria-labelledby="rooms-heading">
      <div className="chapter-pair">
        <div className="chapter-copy">
          <p className="engraving eyebrow">Living Scenes</p>
          <h2 id="rooms-heading">
            Sixteen rooms.
            <br />
            <em>One life.</em>
          </h2>
          <p>
            Choose the rooms you need. Switch scenes from a quiet morning to a weekend away. Even
            when you turn a room off, its memories stay.
          </p>
          <fieldset className="moments" aria-label="Choose a scene">
            {scenes.map((item) => {
              const Icon = item.art;
              return (
                <button
                  type="button"
                  key={item.name}
                  aria-pressed={item === scene && !!room}
                  onClick={() => {
                    choose(item);
                    open(item.rooms[0][0]);
                  }}
                >
                  <Icon size={20} />
                  {item.name}
                </button>
              );
            })}
          </fieldset>
        </div>
        <div className="miniature waterglass">
          <span className="gleam" aria-hidden="true" />
          <div className="scene-print">
            <span className="eyebrow">
              <Lock size={13} /> Mine
            </span>
            <h3 aria-live="polite">{room ? scene.name : selected}</h3>
          </div>
          <fieldset className="room-keys" aria-label={scene.name}>
            {scene.rooms.map(([name, Icon]) => (
              <button
                type="button"
                key={name}
                aria-pressed={name === selected}
                onClick={() => open(name)}
              >
                <Icon size={20} />
                {name}
              </button>
            ))}
          </fieldset>
          <div className="sample-page" key={selected}>
            <h4 aria-live="polite">
              {river ? 'Your days in a timeline' : forge ? 'Make your own room' : room?.[2]}
            </h4>
            {selected === 'Habits' ? (
              <>
                <div className="sample-count">
                  <span aria-live="polite">{steps.length} of 3</span>
                  <Ring value={steps.length / 3} size={40} />
                </div>
                {habits.map((h) => (
                  <button
                    key={h}
                    type="button"
                    aria-pressed={steps.includes(h)}
                    onClick={() =>
                      mark(steps.includes(h) ? steps.filter((x) => x !== h) : [...steps, h])
                    }
                  >
                    <span>{steps.includes(h) && <Check size={15} />}</span>
                    {h}
                  </button>
                ))}
              </>
            ) : selected === 'Notes' ? (
              <textarea
                value={note}
                className="input"
                aria-label="Scratchpad"
                placeholder="The first thing I heard this morning…"
                onChange={(e) => write(e.target.value)}
              />
            ) : river ? (
              <>
                {story ? (
                  <p className="river-tale">
                    “In April we walked around the block. By June we were walking by the sea, just
                    like we’d planned.”
                  </p>
                ) : (
                  memories.map(([month, line]) => (
                    <p key={month}>
                      <strong>{month}</strong> · {line}
                    </p>
                  ))
                )}
                <button type="button" aria-pressed={story} onClick={() => read(!story)}>
                  <BookOpen size={17} />
                  {story ? 'Back to the timeline' : 'Read in Story Mode'}
                </button>
              </>
            ) : forge ? (
              <>
                <input
                  className="input"
                  aria-label="Name your room"
                  placeholder="Name a room, like Garden"
                  maxLength={32}
                  value={roomName}
                  onChange={(e) => nameRoom(e.target.value)}
                />
                <p aria-live="polite">
                  <strong>{roomName.trim() || 'Garden'}</strong> · Choose what to record, from the
                  first bud to the last harvest.
                </p>
              </>
            ) : (
              <>
                <p>{room && room.length > 3 && room[3]}</p>
                {selected === 'Money' && <Ring value={0.75} />}
                <button
                  type="button"
                  onClick={() => {
                    const next =
                      (scene.rooms.findIndex(([name]) => name === selected) + 1) %
                      scene.rooms.length;
                    open(scene.rooms[next]?.[0] ?? scene.rooms[0][0]);
                  }}
                >
                  Next room <ArrowRight size={16} />
                </button>
              </>
            )}
          </div>
          <fieldset className="extras" aria-label="Beyond the rooms">
            <button type="button" aria-pressed={river} onClick={() => open('The River')}>
              <Waves size={18} />
              The River
            </button>
            <button type="button" aria-pressed={forge} onClick={() => open('Trifena Forge')}>
              <Hammer size={18} />
              Trifena Forge
            </button>
          </fieldset>
        </div>
      </div>
    </section>
  );
}

const rituals = [
  [
    'Together Days',
    Sprout,
    'Keep a shared habit in your own time zones. When you both finish your walk, the day blooms.',
    'See a week together',
    'Five walks together, two days of rest.',
  ],
  [
    'Appreciation Jar',
    Flower2,
    'Tuck away little thank-yous until your anniversary.',
    'Open on our anniversary',
    '“You always leave the porch light on for me.”',
  ],
  [
    'Time-Capsule Letters',
    Mail,
    'Seal a letter for a date you choose. Let a future morning bring it back.',
    'Open a year from now',
    '“Do we still take the long way home to see the magnolias?”',
  ],
  [
    'Secret Wishlists',
    Gift,
    'Claim a wish together with friends. The lucky person still gets a surprise.',
    'Peek at a gift plan',
    'A pair of binoculars for our bird walks. Already claimed, still a secret.',
  ],
  [
    'State of Us',
    MessagesSquare,
    'Answer separately. Neither sees a word until you’ve both finished.',
    'Reveal both answers',
    '“I miss our walks.”   “Let’s save Sunday mornings for us.”',
  ],
] as const;

function Thread() {
  return (
    <svg
      className="water-thread"
      aria-hidden="true"
      viewBox="0 0 1440 160"
      preserveAspectRatio="none"
      fill="none"
      stroke="currentColor"
      strokeWidth="0.8"
    >
      <path d="M0 49C260 42 383 116 653 90S1110-5 1440 110M0 79C330-9 451 161 794 73S1200 71 1440 114" />
      <path d="M0 63C220 7 388 135 702 90S1077-22 1440 125" strokeDasharray="2 6" />
      <path
        stroke="none"
        fill="currentColor"
        d="M284 59l3 12 10 3-10 3-3 12-3-12-10-3 10-3zM1144 20l3 14 12 3-12 3-3 14-3-14-12-3 12-3z"
      />
    </svg>
  );
}

function Together({ style }: { style: ArtStyle }) {
  const [shared, share] = useState(false);
  const [active, select] = useState<(typeof rituals)[number] | null>(rituals[0]);
  const [revealed, reveal] = useState(false);
  return (
    <section className="devotion" id="together" aria-labelledby="together-heading">
      <Thread />
      <div className="chapter-copy">
        <p className="engraving eyebrow">Together</p>
        <h2 id="together-heading">
          Built for two, <em>held in trust.</em>
        </h2>
        <p>
          Your space begins private. When you both say yes, choose what to share, room by room. You
          can always change your mind.
        </p>
      </div>
      <div className="chapter-pair">
        <div className="pond" data-shared={shared}>
          <img src={paint(style, 'pair')} alt="" width="1020" height="680" loading="lazy" />
          <span className="pond-sparkle" aria-hidden="true" />
          <div className="permission waterglass">
            <span className="gleam" aria-hidden="true" />
            <div className="line">
              <Lock size={16} /> Mine{' '}
              <Switch
                label="Share habit totals after you both agree"
                checked={shared}
                set={share}
              />
              <Users size={16} /> Us
            </div>
            <p aria-live="polite">
              {shared
                ? 'Both agreed. Only your habit totals are visible.'
                : 'Your habits and journal are yours alone.'}
            </p>
          </div>
        </div>
        <div className="rituals-book">
          <h3>
            Little rituals <em>for us</em>
          </h3>
          {rituals.map((item) => {
            const [name, Icon, description, action, gift] = item;
            const current = item === active;
            return (
              <div key={name}>
                <button
                  type="button"
                  className="ritual-choice"
                  aria-expanded={current}
                  onClick={() => {
                    select(current ? null : item);
                    reveal(false);
                  }}
                >
                  <Icon size={20} />
                  {name}
                  {current ? <Feather size={17} /> : <Plus size={17} />}
                </button>
                {current && (
                  <div className="ritual-words">
                    <p>{description}</p>
                    <button
                      type="button"
                      onClick={() => reveal(!revealed)}
                      aria-expanded={revealed}
                    >
                      {revealed ? 'Tuck it away' : action} <ArrowRight size={15} />
                    </button>
                    <div aria-live="polite">{revealed && <p className="river-tale">{gift}</p>}</div>
                  </div>
                )}
              </div>
            );
          })}
        </div>
      </div>
    </section>
  );
}

export default function WelcomeChapters({ style }: { style: ArtStyle }) {
  return (
    <>
      <Rooms />
      <Together style={style} />
    </>
  );
}
