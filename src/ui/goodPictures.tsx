import { PALETTE, type Colour } from './mapPixels';

/** The colour each letter of a picture stands for; '.' is empty and shows the plate. */
const INKS: Record<string, Colour> = {
  '#': PALETTE.ink,
  w: PALETTE.snow,
  p: PALETTE.parchment,
  o: PALETTE.peakLight,
  O: PALETTE.mountain,
  m: PALETTE.mountainShadow,
  r: PALETTE.red,
  d: PALETTE.forestShade,
  g: PALETTE.forestLight,
  b: PALETTE.river,
};

/**
 * Goods that do not read as a one-colour 9 x 9 icon, painted on a 12 x 12 grid: at two screen pixels each it fills the
 * 24 px plate of `.good-icon`.
 */
export const GOOD_PICTURES = {
  /** A roast leg on the bone. */
  food: [
    '............',
    '.....####...',
    '....#OOoo#..',
    '...#OOoooo#.',
    '...#Oooooo#.',
    '...#oooooo#.',
    '...##oooo#..',
    '..#ww####...',
    '.##www#.....',
    '#wwww#......',
    '.##ww#......',
    '...##.......',
  ],
  /** Three trunks seen from a corner: the sawn ends in front, the length running back. */
  wood: [
    '......####..',
    '....##OOOO#.',
    '..##OOoooo#.',
    '.###oooomm#.',
    '#ppp#omm####',
    '#pop#m##OOO#',
    '#ppp##OOooo#',
    '.####ooommm#',
    '#ppp#ppp#m#.',
    '#pop#pop##..',
    '#ppp#ppp#...',
    '.###.###....',
  ],
  /** Striped weave with a fringe, hung over a rail. */
  cloth: [
    '............',
    '.##########.',
    '#oooooooooo#',
    '.##########.',
    '..bbbbbbbb..',
    '..bwwwwwwb..',
    '..bbbbbbbb..',
    '..brrrrrrb..',
    '..bbbbbbbb..',
    '..bwwwwwwb..',
    '..bbbbbbbb..',
    '..b.b..b.b..',
  ],
  /** A corked bottle with a label. */
  wine: [
    '....###.....',
    '....#r#.....',
    '....#d#.....',
    '....#d#.....',
    '...#gdd#....',
    '..#gdddd#...',
    '..#gdddd#...',
    '..#ppppp#...',
    '..#prrpp#...',
    '..#ppppp#...',
    '..#gdddd#...',
    '...#####....',
  ],
} as const satisfies Record<string, readonly string[]>;

export type PicturedGood = keyof typeof GOOD_PICTURES;

const SIZE = 12;

const pathsOf = (rows: readonly string[]) =>
  Object.entries(INKS)
    .map(([ink, fill]) => ({ fill, d: rows.flatMap((row, y) => [...row].map((c, x) => (c === ink ? `M${x} ${y}h1v1h-1z` : ''))).join('') }))
    .filter(({ d }) => d);

/** One path of unit squares per colour, built once. */
const PATHS = Object.fromEntries(Object.entries(GOOD_PICTURES).map(([good, rows]) => [good, pathsOf(rows)])) as Record<
  PicturedGood,
  ReturnType<typeof pathsOf>
>;

export function GoodPicture({ good }: { good: PicturedGood }) {
  return (
    <svg className="icon" width={SIZE * 2} height={SIZE * 2} viewBox={`0 0 ${SIZE} ${SIZE}`} shapeRendering="crispEdges" aria-hidden="true" focusable="false">
      {PATHS[good].map(({ fill, d }) => (
        <path key={fill} fill={fill} d={d} />
      ))}
    </svg>
  );
}
