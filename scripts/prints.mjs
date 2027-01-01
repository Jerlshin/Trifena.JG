/**
 * Cuts the small ink drawings into one sheet, public/art/prints.svg. Run `node scripts/prints.mjs`
 * after changing a line here. Every drawing stands on a 120 × 72 grid in two inks: the ink of the
 * page (`currentColor`) and the sun. Where one shape lies over another the paper shows between them.
 */
import { writeFileSync } from 'node:fs';

const n = (v) => String(Math.round(v * 10) / 10);
const rad = (deg) => (deg * Math.PI) / 180;
/** Moves a drawing made of absolute M, L, Q, C and Z. */
function put(path, { x = 0, y = 0, size = 1, turn = 0, flip = false } = {}) {
  const [c, s] = [Math.cos(rad(turn)), Math.sin(rad(turn))];
  return path.replace(/(-?[\d.]+)[ ,]+(-?[\d.]+)/g, (_, a, b) => {
    const [px, py] = [Number(a) * size * (flip ? -1 : 1), Number(b) * size];
    return `${n(x + px * c - py * s)} ${n(y + px * s + py * c)}`;
  });
}
/** One leaf from its foot to its tip. `bend` gives it a lean, `wide` its belly. */
function leaf(x, y, turn, long, wide = 0.3, bend = 0) {
  return put(
    `M0 0C${long * 0.2} ${-long * wide} ${long * 0.66} ${-long * (wide + bend)} ${long} ${-long * bend}C${long * 0.74} ${long * (wide - bend)} ${long * 0.28} ${long * wide} 0 0Z`,
    { x, y, turn },
  );
}
/** Petals around a heart. */
function bloom(x, y, r, petals = 5, turn = -90, wide = 0.42) {
  return Array.from({ length: petals }, (_, i) =>
    leaf(
      x + Math.cos(rad(turn + (i * 360) / petals)) * r * 0.24,
      y + Math.sin(rad(turn + (i * 360) / petals)) * r * 0.24,
      turn + (i * 360) / petals,
      r * 0.8,
      wide,
    ),
  ).join('');
}
const swallow =
  'M30 9Q26 5 21 7Q15 0 2 -4Q11 4 13 11Q7 13 -2 11L5 14.5L-1 19Q11 18 16 14.5Q17 22 11 30Q22 23 24 12.5Q28 12 30 9Z';
const gull = 'M0 2Q5 -4 9 0Q14 -5 20 -1Q14 -1 10 4Q5 0 0 2Z';
const perched =
  'M27 9.5L21.5 7.5Q19.5 3 14.5 3.6Q9.6 4.6 9 10Q7.6 15 2 20L-8 30L-1 28.6Q8 27.5 13.5 23.5Q21 18.5 21 11.5Z';
const wing = 'M3 21.5Q9 21 14 15.5Q11 23 3 21.5Z';

const ink = (d) => `<path fill="currentColor" d="${d}"/>`;
const line = (d, w) => `<path${w ? ` stroke-width="${w}"` : ''} d="${d}"/>`;
const paper = (d) => `<path fill="var(--card-stock)" stroke="none" d="${d}"/>`;
const sheet = (d) => `<path fill="var(--card-stock)" d="${d}"/>`;
const warm = (d) => `<path fill="var(--sun)" stroke="none" opacity=".8" d="${d}"/>`;
const sun = (x, y, r, o = 0.76) =>
  `<circle cx="${x}" cy="${y}" r="${r}" fill="var(--sun)" stroke="none" opacity="${o}"/>`;
const dot = (x, y, r, fill = 'currentColor') =>
  `<circle cx="${x}" cy="${y}" r="${r}" fill="${fill}" stroke="none"/>`;
const bird = (at) => ink(put(perched, at)) + paper(put(wing, at));

const drawings = {
  // Habits. Two stems that climb by holding each other.
  entwined: [
    sun(70, 27, 19),
    line('M44 65C38 52 72 48 64 34C58 24 42 26 48 10M68 65C74 52 42 48 50 34C56 24 74 26 66 8'),
    ink(
      leaf(45, 57, 196, 17, 0.28, -0.12) +
        leaf(67, 57, -16, 17, 0.28, 0.12) +
        leaf(49, 38, 200, 20, 0.28, -0.14) +
        leaf(65, 38, -24, 21, 0.28, 0.14) +
        leaf(47, 17, 214, 17, 0.28, -0.1) +
        leaf(67, 16, -34, 18, 0.28, 0.1) +
        leaf(48, 10, -104, 9, 0.34) +
        leaf(66, 8, -74, 8, 0.34),
    ),
    line('M26 67Q56 63 92 66M84 61L97 59'),
  ],
  // Tasks. The next hill, and two who are already on their way.
  hill: [
    sun(77, 29, 19),
    sheet('M6 55Q26 37 45 40L60 32L82 45L98 37L116 52'),
    ink('M11 60L35 51L58 55L86 43L112 56Q57 51 11 60Z'),
    line('M4 63L51 60M46 65L110 60'),
    ink(put(gull, { x: 19, y: 23, size: 0.62, turn: -8 }) + put(gull, { x: 33, y: 15, size: 0.78, turn: 6 })),
  ],
  // Notes. A feather, and forget-me-nots where it was laid down.
  quill: [
    sun(76, 27, 19),
    line('M11 62Q31 64 57 61T104 62M39 60Q58 37 82 20'),
    ink('M47 49Q46 29 59 23L58 30Q64 14 96 7L83 27L74 29L79 30Q74 41 52 45L87 14Z'),
    line('M22 61Q18 52 21 42M21 54Q28 50 29 45'),
    ink(bloom(21, 38, 6.5) + bloom(31, 42, 5) + leaf(20, 55, 200, 9, 0.3)),
    dot(21, 38, 1.4, 'var(--sun)'),
    dot(31, 42, 1.1, 'var(--sun)'),
  ],
  // Journal. The moon in a branch, and someone awake beside it.
  moonbough: [
    warm('M78 7A21 21 0 1 0 93 41A18 18 0 0 1 78 7Z'),
    line('M8 52Q34 50 56 43T112 45M34 49Q28 41 30 33M84 42Q92 34 103 32M62 42Q64 52 74 57'),
    ink(
      leaf(30, 34, -112, 13) +
        leaf(31, 41, 202, 12) +
        leaf(18, 52, 206, 11) +
        leaf(103, 32, -28, 13) +
        leaf(94, 34, -94, 10) +
        leaf(74, 57, 30, 13) +
        leaf(66, 50, 118, 11) +
        leaf(111, 45, 14, 9),
    ),
    bird({ x: 45, y: 16.5, size: 0.92 }),
  ],
  // Scripture. A dove that comes back with an olive branch.
  dove: [
    sun(44, 30, 20),
    sheet('M82 32Q76 27 69 30Q60 12 36 4Q42 18 52 31Q40 38 20 37L29 42L20 48Q42 51 57 43Q72 44 77 36Z'),
    line('M40 10Q50 20 60 31M46 22Q52 28 57 33M26 42Q36 43 45 41'),
    dot(75, 32.4, 1.2),
    line('M81 33Q92 34 104 44'),
    ink(
      leaf(87, 34, -48, 11) +
        leaf(89, 35, 66, 11) +
        leaf(95, 38, -34, 11) +
        leaf(97, 40, 84, 10) +
        leaf(103, 44, 24, 10),
    ),
    line('M22 62Q52 58 88 61M70 65L94 64'),
  ],
  // Money. What was sown together, bound together.
  wheat: [
    sun(61, 28, 20),
    line('M46 66Q58 42 42 14M60 66Q61 40 61 9M74 66Q62 42 79 14'),
    ink(
      [
        [42, 14, -106],
        [61, 9, -90],
        [79, 14, -72],
      ]
        .map(([x, y, turn]) => {
          const back = rad(turn + 180);
          return [0, 1, 2, 3]
            .map((i) => {
              const [px, py] = [x + Math.cos(back) * i * 6.4, y + Math.sin(back) * i * 6.4];
              return leaf(px, py, turn - 30, 9, 0.3) + leaf(px, py, turn + 30, 9, 0.3);
            })
            .join('');
        })
        .join('') + leaf(53, 52, 214, 20, 0.16, -0.14),
    ),
    line('M52 49Q61 53 70 49M52 52Q61 56 69 52M30 67Q60 63 94 66'),
  ],
  // Insights. Two drops, and the place where their rings meet.
  rings: [
    sun(60, 21, 15),
    line(
      'M12 50A30 9 0 1 0 72 50A30 9 0 1 0 12 50M24 50A18 5.4 0 1 0 60 50A18 5.4 0 1 0 24 50M48 50A30 9 0 1 0 108 50A30 9 0 1 0 48 50M60 50A18 5.4 0 1 0 96 50A18 5.4 0 1 0 60 50',
      1.3,
    ),
    ink('M42 32Q36 42 42 45.5Q48 42 42 32ZM78 27Q72 37 78 40.5Q84 37 78 27Z'),
    dot(42, 50.5, 1.8),
    dot(78, 50.5, 1.8),
  ],
  // Goals. Two trees on the top, after all that way.
  summit: [
    sun(66, 24, 18),
    sheet('M8 64L42 36L52 42L72 25L84 36L94 33L114 64'),
    ink('M72 25L84 36L94 33L114 64Q94 58 82 48Q76 40 72 25Z'),
    line('M30 64Q50 60 44 54T60 44T70 30', 1.3),
    line('M68 27L66 15M74 27L77 13'),
    ink('M66 22Q60 17 63 9Q64 3 66.5 1Q69.5 5 70 11Q71 18 66 22ZM75 21Q70 15 74 7Q76 1 79.500 0Q82 5 81 11Q81 18 75 21Z'),
    line('M4 65Q60 61 118 65'),
  ],
  // Time. Two swallows over the last of the light.
  swallows: [
    warm('M39 56A21 21 0 0 1 81 56Z'),
    line('M8 56H34M86 56H112M28 61H92M44 66H74'),
    ink(
      put(swallow, { x: 18, y: 22, size: 0.94, turn: -14 }) +
        put(swallow, { x: 104, y: 10, size: 0.8, turn: 8, flip: true }),
    ),
  ],
  // Body. Still water, and what opens on it.
  lotus: [
    sun(60, 25, 18),
    sheet('M60 54Q34 54 24 36Q42 34 54 46ZM60 54Q86 54 96 36Q78 34 66 46Z'),
    ink('M60 54Q40 46 42 23Q56 30 60 46Q64 30 78 23Q80 46 60 54Z'),
    sheet('M60 54Q49 38 60 16Q71 38 60 54Z'),
    line('M18 58Q40 54 60 58T102 58M34 63Q60 60 86 63M50 67H72'),
    ink(leaf(22, 58, 184, 14, 0.2) + leaf(98, 58, -4, 14, 0.2)),
  ],
  // People. Two on one branch, close enough to talk quietly.
  lovebirds: [
    sun(60, 25, 19),
    line('M8 55Q36 48 60 51T113 46M26 51Q18 44 18 35M96 49Q104 56 112 58'),
    ink(
      leaf(18, 36, -104, 12) +
        leaf(20, 43, 196, 11) +
        leaf(12, 54, 148, 10) +
        leaf(102, 47, -58, 12) +
        leaf(111, 46, -14, 9) +
        leaf(110, 57, 32, 10) +
        leaf(88, 50, 70, 10),
    ),
    bird({ x: 33, y: 22 }),
    bird({ x: 88, y: 22.5, flip: true }),
    line('M43 46V51M46 45V50.5M75 46V50.5M78 47V50.5', 1.2),
  ],
  // Travel. A small boat with company.
  boat: [
    sun(76, 29, 20),
    ink('M28 50Q57 54 84 48L74 56H40Z'),
    line('M56 50V9L28 45L51 43L56 13M61 21L76 43L61 45ZM9 57H29M88 54H109M22 62Q50 60 69 62T102 60M51 66H71'),
    ink(put(gull, { x: 15, y: 25, size: 0.66, turn: -6 }) + put(gull, { x: 29, y: 17, size: 0.54, turn: 8 })),
  ],
  // Upkeep. Three that are kept warm.
  nest: [
    sun(63, 24, 18),
    line('M6 60Q30 54 54 57T114 50M92 53Q102 44 104 32M24 56Q16 48 17 39'),
    sheet('M47 40Q48 30 53 30Q59 31 59 41ZM57 41Q58 27 64 27Q71 28 70 41ZM68 41Q69 31 74 31Q79 32 79 40Z'),
    ink('M37 39Q62 46 88 38Q86 57 63 58Q40 58 37 39Z'),
    `<g stroke="var(--card-stock)" stroke-width="1.1">${line('M44 46Q60 52 80 45M47 51Q64 56 77 50M52 43Q62 54 74 54')}</g>`,
    line('M32 41L42 42M34 47L41 46M93 39L84 42M92 46L84 46'),
    ink(
      leaf(104, 33, -84, 12) +
        leaf(102, 42, -18, 12) +
        leaf(97, 48, -128, 11) +
        leaf(17, 40, -100, 11) +
        leaf(19, 49, 198, 11) +
        leaf(112, 50, 10, 8),
    ),
  ],
  // Library. A page kept open by a flower.
  book: [
    sun(77, 25, 18),
    line('M60 50Q62 32 54 14M59 38Q66 32 72 31M58 28Q50 26 46 20'),
    ink(bloom(53, 12, 9, 6) + leaf(71, 31, -14, 12) + leaf(47, 21, 212, 11) + leaf(60, 43, -40, 11)),
    dot(53, 12, 2, 'var(--sun)'),
    sheet('M60 62Q42 50 16 54V43Q42 39 60 51Q78 39 104 43V54Q78 50 60 62Z'),
    ink('M60 62Q42 50 16 54V58Q42 55 60 66Q78 55 104 58V54Q78 50 60 62Z'),
    line('M60 51V62M25 47Q40 46 51 51M95 47Q80 46 69 51', 1.2),
  ],
  // Hearth. Two cups, one steam.
  cups: [
    sun(60, 24, 17),
    sheet('M26 42H54Q54 58 40 58Q26 58 26 42ZM66 42H94Q94 58 80 58Q66 58 66 42Z'),
    ink('M26 42H54Q53.800 47 52 50Q40 53 28 50Q26.200 47 26 42ZM66 42H94Q93.800 47 92 50Q80 53 68 50Q66.200 47 66 42Z'),
    line('M26 45Q17 44 18 50Q20 55 29 53M94 45Q103 44 102 50Q100 55 91 53'),
    line('M42 37C36 29 56 27 58 19C59 14 54 10 51 13M78 37C84 29 64 27 62 19C61 14 66 10 69 13', 1.3),
    line('M16 62Q60 58 104 62M44 66H78'),
  ],
  // Decisions. One breath, and every seed finds a way.
  dandelion: [
    sun(44, 26, 19),
    line('M44 30Q50 48 42 66', 1.6),
    line(
      Array.from({ length: 13 }, (_, i) => {
        const a = rad(-205 + i * 20);
        const far = i % 2 ? 15 : 17;
        return `M44 28L${n(44 + Math.cos(a) * far)} ${n(28 + Math.sin(a) * far)}`;
      }).join(''),
      1,
    ),
    ...Array.from({ length: 13 }, (_, i) => {
      const a = rad(-205 + i * 20);
      const far = i % 2 ? 16 : 18;
      return dot(n(44 + Math.cos(a) * far), n(28 + Math.sin(a) * far), 1.5);
    }),
    dot(44, 28, 3),
    line('M72 24L78 18M78 18L74.500 15M78 18L79 13.500M78 18L82.500 16.500M87 38L94 33M94 33L91 29.500M94 33L95.500 28.500M94 33L98.500 32M99 16L105 11M105 11L101.500 8.500M105 11L106 6.500M105 11L109.500 10', 1.2),
    ink(leaf(44, 62, 206, 20, 0.16, -0.16) + leaf(44, 62, -30, 24, 0.15, 0.16)),
    line('M20 67Q50 63 88 66'),
  ],
  // The River. Two who share the water.
  swans: [
    sun(60, 27, 19),
    sheet('M43 45Q28 38 12 42Q16 54 32 55Q46 55 45 45ZM77 45Q92 38 108 42Q104 54 88 55Q74 55 75 45Z'),
    line('M44 48Q50 40 46 33Q40 24 47 19Q52 17 54 21', 3.4),
    line('M76 48Q70 40 74 33Q80 24 73 19Q68 17 66 21', 3.4),
    ink('M52.500 19L59 24L53 23.500ZM67.500 19L61 24L67 23.500Z'),
    line('M17 45Q28 44 38 50M103 45Q92 44 82 50', 1.2),
    line('M10 58Q36 55 60 58T112 58M26 63Q60 60 96 63M48 67H74'),
  ],
  // Connections. Two crowns, one shade, and roots that found each other.
  trees: [
    sun(60, 20, 17),
    line('M40 58Q44 46 41 32M80 58Q76 46 79 30M42 44L34 37M78 44L87 37M42 40L50 33M78 41L70 34', 1.8),
    ink(
      'M41 3C52 3 58 13 55 23Q52 33 41 34Q30 33 27 23C24 13 30 3 41 3ZM79 2C90 2 96 12 93 22Q90 32 79 33Q68 32 65 22C62 12 68 2 79 2Z',
    ),
    `<g stroke="var(--card-stock)" stroke-width="1.2">${line('M41 33V12M41 26L33 19M41 24L49 17M41 18L36 13M79 32V11M79 25L71 18M79 23L87 16M79 17L84 12')}</g>`,
    ink(leaf(34, 38, 196, 9) + leaf(87, 38, -16, 9) + leaf(50, 34, -20, 8) + leaf(70, 34, 200, 8)),
    line('M12 58Q36 56 60 58T108 58M40 58Q48 66 60 62T80 58M40 58Q32 64 24 65M80 58Q88 64 96 65', 1.3),
  ],
  // Rituals. A light that is put out for someone.
  lantern: [
    sun(60, 38, 24, 0.34),
    line('M10 12Q40 4 66 9T112 7M60 9V19M26 9Q24 17 18 21M96 7Q99 15 106 18'),
    ink(
      leaf(18, 21, 128, 11) +
        leaf(25, 14, 30, 11) +
        leaf(106, 18, 44, 11) +
        leaf(98, 12, 136, 11) +
        leaf(40, 7, 62, 10) +
        leaf(82, 8, 108, 10) +
        leaf(11, 12, 176, 8),
    ),
    warm('M52 23H68Q80 38 68 53H52Q40 38 52 23Z'),
    line('M52 23H68Q80 38 68 53H52Q40 38 52 23ZM60 23V53M55 23Q48 38 55 53M65 23Q72 38 65 53', 1.3),
    ink('M51 19H69V23H51ZM52 53H68V56H52Z'),
    line('M60 56V64M57 60V66M63 60V66', 1.2),
  ],
  // The Forge. What grows when nobody planned the meadow.
  wildflowers: [
    sun(74, 27, 18),
    line('M58 66Q56 44 38 26M60 66Q62 40 61 20M62 66Q66 46 84 34M59 54Q48 50 44 44M61 48Q70 42 73 38'),
    ink(
      bloom(37, 23, 10, 6) +
        bloom(61, 15, 11, 7) +
        bloom(86, 32, 9, 5) +
        leaf(57, 57, 206, 18, 0.2, -0.12) +
        leaf(63, 57, -28, 20, 0.2, 0.12) +
        leaf(44, 44, 222, 8) +
        leaf(73, 38, -44, 8),
    ),
    dot(37, 23, 2.2, 'var(--sun)'),
    dot(61, 15, 2.4, 'var(--sun)'),
    dot(86, 32, 2, 'var(--sun)'),
    line('M30 67Q60 63 94 66'),
  ],
  // Manage modules. Everything begins this small.
  sprouts: [
    sun(60, 27, 18),
    line('M28 60Q29 50 27 42M60 59Q58 42 61 27M92 60Q91 48 94 38'),
    ink(
      leaf(27, 44, 206, 13, 0.34) +
        leaf(27, 42, -36, 14, 0.34) +
        leaf(60, 42, 204, 18, 0.32) +
        leaf(60, 36, -28, 19, 0.32) +
        leaf(61, 28, -98, 13, 0.34) +
        leaf(93, 46, 202, 14, 0.34) +
        leaf(94, 40, -42, 15, 0.34),
    ),
    line('M10 62Q28 57 46 61T82 60T112 61M34 67Q60 64 88 66'),
  ],
  // Settings. A branch at one’s own window.
  blossom: [
    sun(84, 24, 18),
    line('M6 62Q30 58 48 44T92 24M30 56Q28 44 34 36M62 36Q74 42 88 42M74 30Q76 20 86 12', 1.7),
    ink(
      bloom(36, 31, 10) +
        bloom(58, 30, 11, 5, -60) +
        bloom(91, 42, 8, 5, -20) +
        bloom(88, 10, 8, 5, -40) +
        leaf(18, 60, -62, 13) +
        leaf(46, 46, 82, 13) +
        leaf(92, 24, -20, 13) +
        leaf(80, 42, 74, 11),
    ),
    dot(36, 31, 2.1, 'var(--sun)'),
    dot(58, 30, 2.3, 'var(--sun)'),
    dot(91, 42, 1.7, 'var(--sun)'),
    dot(88, 10, 1.7, 'var(--sun)'),
    ink(leaf(44, 62, 24, 5, 0.42) + leaf(66, 57, -24, 5, 0.42)),
  ],
  // Backup. All of it, kept in something small.
  acorn: [
    sun(62, 27, 18),
    line('M14 16Q40 8 62 14T108 12M48 11Q48 18 45 23M76 14Q77 20 80 25'),
    sheet('M33 32H57Q57 48 45 56Q33 48 33 32ZM68 34H92Q92 50 80 58Q68 50 68 34Z'),
    ink('M31 32Q32 22 45 22Q58 22 59 32Q45 36 31 32ZM66 34Q67 24 80 24Q93 24 94 34Q80 38 66 34Z'),
    ink(
      leaf(24, 13, 112, 15, 0.34) +
        leaf(62, 14, 84, 16, 0.34) +
        leaf(100, 12, 64, 15, 0.34) +
        leaf(36, 11, -50, 11) +
        leaf(86, 13, -38, 11),
    ),
    line('M28 65Q60 61 94 65'),
  ],
  // Trash. What is let go comes down slowly.
  falling: [
    sun(50, 24, 17),
    ink(
      leaf(36, 34, -28, 30, 0.3, 0.1) +
        leaf(80, 24, 128, 19, 0.3, -0.1) +
        leaf(86, 50, -160, 16, 0.3, 0.08),
    ),
    `<g stroke="var(--card-stock)" stroke-width="1.1">${line('M39 33Q49 29 59 20M78 27Q75 31 71 36M83 49Q79 48 74 46')}</g>`,
    line('M36 34L29 38M80 24L85 18M86 50L92 52M96 20Q104 26 98 34M24 20Q17 27 24 34', 1.2),
    line('M20 62Q50 58 76 61T104 60M44 67H74'),
  ],
};

const body = Object.entries(drawings)
  .map(
    ([id, parts]) =>
      `<symbol id="${id}" viewBox="0 0 120 72"><g fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round">${parts.join('')}</g></symbol>`,
  )
  .join('\n');
writeFileSync(
  'public/art/prints.svg',
  `<svg xmlns="http://www.w3.org/2000/svg">\n${body.replace(/\.\d00\b/g, (m) => m.slice(0, 2))}\n</svg>\n`,
);
console.log(Object.keys(drawings).length, 'drawings');

/** The ornament at the foot of a page, as in an old book. One ink, used as a mask. */
const stem = 'M118 15Q92 7 70 15T22 13M122 15Q148 7 170 15T218 13';
const tails = {
  // Two sprigs that lean toward one berry.
  vine:
    line(stem, 1.4) +
    ink(
      [
        [92, 11.5, 206],
        [92, 11.5, 152],
        [70, 15, 212],
        [72, 14.5, 148],
        [48, 17.5, 206],
        [46, 17.5, 156],
        [22, 13, 184],
      ]
        .flatMap(([x, y, turn]) => [leaf(x, y, turn, 11, 0.3), leaf(240 - x, y, 180 - turn, 11, 0.3)])
        .join(''),
    ) +
    dot(120, 15, 3.6),
  // Two birds, going the same way home.
  birds:
    line('M20 20Q56 14 92 19M148 19Q184 14 220 20M40 24H74M166 24H200', 1.3) +
    ink(
      put(swallow, { x: 88, y: 6, size: 0.56, turn: -10 }) +
        put(swallow, { x: 152, y: 5, size: 0.56, turn: 10, flip: true }),
    ) +
    dot(120, 17, 4),
  // A drop, and how far it is heard.
  water:
    line(
      'M102 20Q111 15.500 120 15.500T138 20Q129 24.500 120 24.500T102 20M82 20Q96 11 112 10M158 20Q144 11 128 10M14 18Q44 13 72 18M226 18Q196 13 168 18M36 23H62M204 23H178',
      1.3,
    ) + ink('M120 2Q115 9.500 120 12.500Q125 9.500 120 2Z'),
};
for (const [id, art] of Object.entries(tails))
  writeFileSync(
    `public/art/tail-${id}.svg`,
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 240 30" fill="none" stroke="#000" color="#000" stroke-width="1" stroke-linecap="round" stroke-linejoin="round">${art.replace(/\.(\d)00\b/g, '.$1')}</svg>\n`,
  );

/** The current behind the habits: a broad band and two fine lines, stretched to the width it gets. */
writeFileSync(
  'public/art/stream.svg',
  '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 600 46" preserveAspectRatio="none"><path opacity=".62" d="M0 27C50 15 90 14 150 22S250 33 300 24 410 11 460 21 560 32 600 20V30C560 42 510 38 460 32S350 24 300 34 200 41 150 33 50 27 0 35Z"/><path d="M0 18C60 8 110 8 160 15S260 24 320 15 440 5 490 13 570 20 600 13V14.400C570 21.500 540 21 490 14.500S380 8 320 16.500 210 23 160 16.500 60 10 0 19.500ZM20 42C80 36 130 40 190 42.500S300 42 350 39 470 36 580 40V41C470 37.500 400 38 350 40.500S250 45 190 44 80 38 20 43Z"/></svg>\n',
);

/** Narrow borders for the margins of Home. The two edges meet the same curve. */
const borders = {
  wisteria:
    line('M8 0C8 56 42 36 31 96S3 150 15 204Q34 260 18 304T8 400', 1.5) +
    ink(bloom(24, 50, 16) + bloom(20, 215, 14, 7) + bloom(34, 237, 8) +
      leaf(32, 80, 212, 26) + leaf(26, 113, 234, 24) + leaf(13, 175, -53, 35) +
      leaf(24, 281, -56, 31) + leaf(11, 332, -45, 30) + leaf(9, 377, -33, 18)) +
    dot(39, 124, 2.5) + dot(31, 143, 1.8) + dot(32, 356, 3.2),
  reeds:
    line('M6 0C6 100 64 78 20 164S20 281 24 323T6 400M3 228Q6 184 30 157M16 365Q26 346 31 306', 1.6) +
    ink(leaf(20, 68, -78, 32) + leaf(31, 111, -132, 42) + leaf(25, 151, -119, 36) +
      leaf(8, 208, -35, 37) + leaf(10, 257, -64, 40) + leaf(20, 297, -73, 42) +
      leaf(23, 328, -102, 47) + leaf(19, 364, -108, 33) + bloom(33, 23, 9)) +
    dot(36, 63, 2) + dot(31, 231, 3) + dot(32, 375, 2),
  surf:
    line('M9 0C9 46 48 53 30 107S4 171 13 219C24 273 53 244 25 334Q9 369 9 400M10 34Q39 71 22 104T6 178M7 226Q30 287 20 321T4 368', 1.4) +
    ink(put(gull, { x: 15, y: 192, turn: -18, size: 1.45 }) +
      put(gull, { x: 22, y: 206, turn: -9 }) + bloom(31, 36, 10, 5, -70, 0.27) +
      bloom(30, 358, 12, 5, -70, 0.28)) +
    dot(27, 138, 4) + dot(20, 155, 2.5) + dot(17, 166, 1.6) + dot(6, 310, 3),
};
for (const [id, art] of Object.entries(borders))
  writeFileSync(
    `public/art/margin-${id}.svg`,
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 48 400" fill="none" stroke="currentColor" stroke-linecap="round">${art}</svg>\n`,
  );
