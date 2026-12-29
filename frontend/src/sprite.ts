import { Grid, Layer, layers, pixelPath, position, stamp } from './pixels';

export const GRID = 27;
const HEAD = { x: 3, y: 7, width: 21, height: 15, center: 13 };

const SPROUT = ['GG.DD', 'GGGD.', '..G..'];
const EYES = {
  open: ['EEEE', 'EEEE', 'EEEE', 'EEEE', 'EEEE', 'EEEE'],
  half: ['....', '....', '....', 'EEEE', 'EEEE', 'EEEE'],
  closed: ['......', '......', '......', '......', 'EEEEEE', '......'],
  happy: ['......', '.EEEE.', 'EEEEEE', 'EE..EE', 'EE..EE', '......'],
  asleep: ['......', '......', '......', 'E....E', '.EEEE.', '......'],
  soft: ['.....', '.....', '.....', '.EEE.', 'E...E', '.....'],
  tight: ['....', 'EE..', '.EE.', '..EE', '.EE.', 'EE..']
};
const MOUTHS = {
  none: [],
  laugh: ['EEEEE', '.EEE.'],
  smile: ['E.....E', '.EEEEE.'],
  small: ['EEEEE'],
  round: ['EEE', 'EEE'],
  o: ['.EEE.', 'EEEEE', 'EEEEE', '.EEE.'],
  wide: ['EEEEEEE', '.EEEEE.'],
  a: ['EEEEEEE', 'EEEEEEE', '.ERRRE.'],
  big: ['EEEEEEE', 'EEEEEEE', '.EEEEE.', '..RRR..']
};
// The scarf puffs up when Pistou hides in it.
const SCARF = [
  { x: 5, y: 22, rows: ['YYYYYYYYYYYYYYYYY', 'AAAAAAAAAAAAAAAAA', '.OOOOOOOOOOOOOOO.'] },
  { x: 3, y: 21, rows: ['..YYYYYYYYYYYYYYYYY..', 'YYYYYYYYYYYYYYYYYYYYY', 'AAAAAAAAAAAAAAAAAAAAA', '.OOOOOOOOOOOOOOOOOOO.'] },
  { x: 2, y: 19, rows: ['...YYYYYYYYYYYYYYYYY...', '.YYYYYYYYYYYYYYYYYYYYY.', 'YYYYYYYYYYYYYYYYYYYYYYY', 'AAAAAYYYYYYYYYYYYYAAAAA',
    'AAAAAAAAAAAAAAAAAAAAAAA', '.OOOOOOOOOOOOOOOOOOOOO.'] }
];
const SCARF_ENDS = [
  ['YYY.......', 'AAYYYY....', '..AAAYYY..', '.....AAYYY', '...OOAAAAY', 'OOOOOOOAAA', 'OO....OOOO'],
  ['..........', 'YYYY......', 'AAAYYYYY..', '...AAAAYYY', '....OOAAAY', '.OOOOOOAAA', 'OOOO..OOOO', 'O.........'],
  ['..........', '..........', '..........', '......YYYY', '....YYYYYY', '...YAAAAAA', '...AAOAAAA', '..YAO.OOOO',
    '..AAO..OO.', '..OO...O..']
];
const MAGNIFIER = {
  ring: ['...aaaa...', '.aa####ao.', '.a######o.', 'a########o', 'a########o', 'a########o', 'a########o', '.o######o.',
    '.oo####oo.', '...oooo...'],
  handle: ['cc....', 'ccc...', '.ccc..', '..ccc.', '...ccc', '....cc'],
  small: ['.aao...', 'akkko..', 'akkko..', 'okkko..', '.oooc..', '....cc.', '.....cc']
};
const LENS = {
  open: Array(8).fill('.EEEEEE.'),
  large: Array(8).fill('EEEEEEEE'),
  half: [...Array(4).fill('........'), ...Array(4).fill('.EEEEEE.')],
  closed: ['........', '........', '........', '........', 'EEEEEEEE', '........', '........', '........']
};
const BUBBLE = {
  small: ['.kkkk.', 'kwwwwk', 'kwwwwk', '.kkkk.'],
  full: ['.kkkkkkkkkk.', 'kwwwwwwwwwwk', 'kw11w22w33wk', 'kw11w22w33wk', 'kwwwwwwwwwwk', '.kkkkkkkkkk.']
};
const VOICE = [
  [],
  ['j...', '....', '....', '.j..', '....', '....', 'j...'],
  ['.j..', 'j...', '....', '.jj.', '....', 'j...', '.j..'],
  ['..j.', '.j..', '....', '..jj', '....', '.j..', '..j.']
];
// First and last column of each row when the right side of the head leans down.
const TILTED = [[2, 8], [2, 15], [0, 18], [0, 18], [0, 20], [0, 20], [0, 20], [0, 20], [0, 20], [0, 20], [0, 20], [0, 20],
  [0, 20], [2, 20], [2, 20], [5, 18], [12, 18]];

const OUTLINE = '#A08C74';
const SCARF_COLORS = { Y: '#FFD21F', A: '#FFAE0D', O: '#FF8112' };
const SPROUT_COLORS = { G: '#4F8A2B', D: '#86B53A' };
const FACE_COLORS = { K: '#1B1512', R: '#F9500F', B: '#F2230F', E: '#FFF6E0' };
const ACCESSORY_COLORS = {
  a: '#FFAE0D', o: '#FF8112', j: '#F9500F', c: '#DE1D0A', k: '#1B1512', w: '#FFFCF3', e: '#FFF6E0', t: '#E3CFA4'
};

// Distances are in pixels of the 27 x 27 grid.
export interface Pose {
  turn: number;
  tilt: number;
  /** Moves the whole head sideways. */
  sway: number;
  faceY: number;
  lookX: number;
  lookY: number;
  eyes: 'open' | 'happy' | 'asleep' | 'soft' | 'tight';
  lid: '' | 'half' | 'closed';
  mouth: keyof typeof MOUTHS;
  /** 1 is red, 2 is red and larger. */
  blush: number;
  sink: number;
  breath: number;
  jump: number;
  /** -1 and 1 lean, 2 is squashed, 3 is stretched. */
  sprout: number;
  /** 0 is up, 2 is down. */
  scarf: number;
  /** 2 is the largest. */
  puff: number;
  /** 1 is put away, 2 is in front of the eye. */
  magnifier: number;
  lensX: number;
  lensY: number;
  lensLook: number;
  lensLarge: boolean;
  bubble: number;
  dots: number;
  voice: number;
}

const FACE: Pose = {
  turn: 0, tilt: 0, sway: 0, faceY: 0, lookX: 0, lookY: 0, eyes: 'open', lid: '', mouth: 'none', blush: 0, sink: 0, breath: 0,
  jump: 0, sprout: 0, scarf: 1, puff: 0, magnifier: 0, lensX: 0, lensY: 0, lensLook: 0, lensLarge: false, bubble: 0, dots: 0, voice: 0
};

export const MOODS = {
  idle: FACE,
  listening: { ...FACE, tilt: 1, faceY: 1, lookY: 1 },
  thinking: { ...FACE, turn: 1, tilt: 1, lookX: 1, lookY: -2, sprout: 1, bubble: 3, dots: 3 },
  tool: { ...FACE, magnifier: 2 },
  talking: { ...FACE, mouth: 'big', voice: 2 },
  happy: { ...FACE, eyes: 'happy', mouth: 'laugh' },
  shy: { ...FACE, eyes: 'soft', faceY: -5, sink: 4, sprout: 2, blush: 2, puff: 2 },
  asleep: { ...FACE, eyes: 'asleep', sink: 1, sprout: 2, scarf: 2 }
} satisfies Record<string, Pose>;
export type Mood = keyof typeof MOODS;

export function draw(pose: Pose, outlined: boolean): Layer[] {
  const grid: Grid = new Map();
  const head: Grid = new Map();
  const { y: top, width, height } = HEAD;
  const left = HEAD.x + pose.sway;
  const headY = pose.jump + Math.max(-1, pose.sink + pose.breath);
  const side = Math.sign(pose.turn);
  const turned = Math.abs(pose.turn) === 2;

  // The neck stays hidden while the head is down.
  stamp(grid, Array(3).fill('K'.repeat(15)), 6, top + height - 3 + pose.jump);
  stamp(grid, SCARF_ENDS[pose.scarf], -4, top + height - 5 + pose.jump);
  const sprout = drawSprout(pose, headY, outlined);

  if (pose.tilt) {
    TILTED.forEach(([first, last], row) => {
      const [from, to] = pose.tilt > 0 ? [first, last] : [width - 1 - last, width - 1 - first];
      stamp(head, ['K'.repeat(to - from + 1)], left + from, top - 1 + row + headY);
    });
  } else {
    const start = left - (pose.turn === 2 ? 1 : 0);
    const end = left + width + (pose.turn === -2 ? 1 : 0);
    for (let row = 0; row < height; row++) {
      const corner = row < 2 || row > height - 3 ? 2 : 0;
      stamp(head, ['K'.repeat(end - start - 2 * corner)], start + corner, top + row + headY);
    }
  }

  const onFace = (cheek: number) => (x: number, y: number): [number, number] =>
    [x + pose.sway, y + headY + cheek * pose.tilt + pose.faceY];
  for (const cheek of [-1, 1]) drawEye(head, pose, cheek, turned && cheek === side, onFace(cheek));
  for (const cheek of [-1, 1]) {
    const far = turned && cheek === side;
    const large = pose.blush === 2;
    const row = (pose.blush ? 'B' : 'R').repeat(far ? 3 : large ? 5 : 4);
    const x = (cheek < 0 ? HEAD.x + (large ? 1 : 2) + (far ? 1 : 0) : HEAD.x + width - 6) + pose.turn;
    stamp(head, large ? [row, row, '.BBB.'] : [row, row], x, top + 10, onFace(cheek));
  }
  const mouth: string[] = MOUTHS[pose.mouth];
  if (mouth.length) stamp(head, mouth, HEAD.center - (mouth[0].length >> 1) + pose.turn, top + 11, onFace(0));
  // The head goes down into the scarf, never below it.
  for (const [cell, letter] of head) if (position(cell)[1] < top + height + pose.jump) grid.set(cell, letter);
  const scarf = SCARF[pose.puff];
  stamp(grid, scarf.rows, scarf.x, scarf.y + pose.jump);

  drawMagnifier(grid, pose, top + 2 + pose.lensY + headY);
  stamp(grid, VOICE[pose.voice], 26, top + 7 + headY);
  if (pose.bubble) stamp(grid, Array(2).fill(outlined ? 'ee' : 'kk'), 24, 7);
  if (pose.bubble === 2) stamp(grid, BUBBLE.small, 22, 1);
  if (pose.bubble === 3) {
    stamp(grid, BUBBLE.full.map(row => row.replace(/[123]/g, dot => Number(dot) <= pose.dots ? 'k' : 't')), 19, 0);
  }

  const visibleSprout = new Map([...sprout].filter(([cell]) => !grid.has(cell)));
  return [
    ...(outlined ? [{ fill: OUTLINE, path: outline(grid, sprout) }] : []),
    ...layers(grid, SCARF_COLORS),
    ...layers(visibleSprout, SPROUT_COLORS),
    ...layers(grid, FACE_COLORS),
    ...layers(grid, ACCESSORY_COLORS)
  ];
}

function drawSprout(pose: Pose, headY: number, outlined: boolean): Grid {
  const sprout: Grid = new Map();
  // On a dark background the stem needs one more pixel to clear the outline.
  const rows = outlined ? [...SPROUT, SPROUT[2]] : SPROUT;
  const lean = Math.abs(pose.sprout) === 1 ? pose.sprout : 0;
  const lift = pose.sprout === 2 ? 1 : pose.sprout === 3 ? -1 : 0;
  const x = HEAD.center - 2 + (Math.abs(pose.turn) === 2 ? Math.sign(pose.turn) : 0) + pose.tilt + pose.sway;
  rows.forEach((row, j) => {
    const y = HEAD.y - rows.length + j + headY;
    if (j < 2) stamp(sprout, [row], x + lean, y + lift);
    else stamp(sprout, pose.sprout === 3 ? [row, row] : [row], x, pose.sprout === 3 ? y - 1 : y);
  });
  return sprout;
}

function drawEye(grid: Grid, pose: Pose, cheek: number, far: boolean, onFace: (x: number, y: number) => [number, number]): void {
  if (pose.magnifier === 2 && cheek > 0) return;
  const open = pose.eyes === 'open';
  const shape = open ? pose.lid || (pose.magnifier ? 'half' : 'open') : pose.eyes;
  let rows = EYES[shape];
  const wide = rows[0].length === 6;
  if (shape === 'tight' && cheek > 0) rows = rows.map(row => [...row].reverse().join(''));
  if (far) rows = rows.map(row => wide ? row.slice(0, 2) + row.slice(3) : row.slice(1));
  // The eyelid follows the eye when it looks down.
  if (shape === 'open' && pose.lookY > 0) rows = rows.slice(pose.lookY);
  const x = (cheek < 0 ? HEAD.x + 4 + (far ? 1 : 0) : HEAD.x + HEAD.width - 8) - (wide ? 1 : 0) + pose.turn + pose.lookX;
  stamp(grid, rows, x, HEAD.y + 4 + pose.lookY, onFace);
}

function drawMagnifier(grid: Grid, pose: Pose, y: number): void {
  const x = 14 + pose.lensX;
  if (pose.magnifier === 1) stamp(grid, MAGNIFIER.small, x + 5, y + 5);
  if (pose.magnifier !== 2) return;
  const eye = LENS[pose.lid || (pose.lensLarge ? 'large' : 'open')];
  stamp(grid, MAGNIFIER.handle, x + 7, y + 8);
  stamp(grid, MAGNIFIER.ring.map((row, j) => row.replace(/#/g, (_, i: number) =>
    eye[j - 1]?.[i - 1 - pose.lensLook] === 'E' ? 'e' : 'k')), x, y);
}

function outline(grid: Grid, sprout: Grid): string {
  const around = (cell: string) => {
    const [x, y] = position(cell);
    return [[x + 1, y], [x - 1, y], [x, y + 1], [x, y - 1]].map(String);
  };
  const isScarf = (cell: string) => (grid.get(cell) ?? '') in SCARF_COLORS;
  const border = new Set([...grid]
    .filter(([, letter]) => letter in FACE_COLORS)
    .flatMap(([cell]) => around(cell))
    .filter(cell => !grid.has(cell) && !sprout.has(cell) && !around(cell).some(isScarf)));
  const isolated = (cell: string) => {
    const [x, y] = position(cell);
    return ![-1, 0, 1].some(i => [-1, 0, 1].some(j => (i || j) && border.has(`${x + i},${y + j}`)));
  };
  return pixelPath([...border].filter(cell => !isolated(cell)));
}
