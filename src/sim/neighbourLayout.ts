/**
 * How a neighbouring village is laid out: lanes, a green, fenced house plots, a churchyard, farm buildings, fields and the
 * small things that make it a village. The lanes come from a hand-drawn plan (`neighbourPlans.json`), turned to suit the
 * land; the rest is filled in along them from the village's name, people, size and what it is known for.
 *
 * It is worked out, never saved, and is scenery: only `neighbourSites.ts` (trees cleared off it), `neighbourFolk.ts` (its people) and the view read it.
 */
import balance from './balance.json';
import type { DecorKind } from './decor';
import { obbCorners, obbOverlap, obbPolylineDistance, type Obb } from './geom';
import { houseLayout, PLOT_FRONT } from './houseLayout';
import { BUILDING_SPECS, SHUTTER_COLOURS, type BuildingKind, type GameMap, type HouseOptions, type Path, type Plot } from './map';
import data from './neighbourPlans.json';
import { laidSamples } from './paths';
import { textHash } from './regionalStyles';
import { createRng } from './rng';
import { samplePath, type Pt } from './spline';
import type { GameState, Neighbour } from './state';
import { naturalHeight } from './terrain';
import { inRegion, inWater } from './world';

/** The small things only these villages have, each with its footprint. */
export const PROP_SIZES = {
  linden: [0.8, 0.8],
  haystack: [0.7, 0.7],
  woodpile: [0.9, 0.35],
  cart: [1.1, 0.5],
  beehives: [0.9, 0.3],
  vegetables: [1, 0.6],
  flowers: [0.5, 0.22],
  logPile: [1.3, 0.7],
  reedStack: [1, 0.6],
  brickStack: [0.9, 0.6],
  stoneBlocks: [1, 0.7],
  clothRack: [1.3, 0.3],
} satisfies Record<string, [number, number]>;
export type PropKind = keyof typeof PROP_SIZES;

export interface VillagePiece extends Obb {
  id: number;
  kind: BuildingKind | PropKind | 'churchyard';
  /** Stands on another piece's ground or on a plot, as a church in its yard does. */
  inside?: boolean;
  house?: HouseOptions;
  /** How wide the plot of a house is (see `Building.plotWidth`). */
  plotWidth?: number;
  /** How far back that plot runs. */
  plotDepth?: number;
  decor?: DecorKind[];
}

export interface VillageLayout {
  plan: string;
  lanes: Path[];
  plots: Plot[];
  pieces: VillagePiece[];
  /** Boxes with a fence along their sides and back, besides the plots. */
  fenced: Obb[];
}

interface Plan {
  lanes: Pt[][];
  green: Pt;
}
export const PLANS = data.plans as unknown as Record<string, Plan>;

const HALF = balance.paths.width / 2;
/** Room between a lane's edge and what stands beside it. */
const VERGE = 0.08;
/** A village has at least this many houses, where the land allows. */
const FEWEST = 4;
/** A box beside a bend steps back this much further, so its front corners stay off the lane. */
const BACK = [0, 0.12, 0.3];
const SPACE = 0.15;
/** Ways a plan is turned to find the one that suits the land. */
const TURNS = 12;
/** A lane broken by water keeps its pieces of at least this length. */
const MIN_LANE = 1.5;
/** The most the ground may rise under a thing, tried in turn. */
const LEVEL = [0.35, 0.8, Infinity];
const FIELDS = new Set<string>(['field', 'orchard', 'vineyard', 'clayPit', 'goosePen']);
const FENCED = new Set<string>(['orchard', 'vineyard']);

const cache = new WeakMap<Neighbour, { key: string; map: GameMap; layout: VillageLayout }>();

/** The layout of the neighbour at `index`, worked out once for where and what it is. */
export function villageLayout(s: GameState, index: number): VillageLayout {
  const n = s.neighbours[index];
  const key = [index, n.x, n.y, n.radius, n.name, n.culture, n.size, n.specialty].join('|');
  const known = cache.get(n);
  if (known?.key === key && known.map === s.map) return known.layout;
  const layout = layOut(s.map, n, index);
  cache.set(n, { key, map: s.map, layout });
  return layout;
}

/** The layouts of the villages that have been found, which are the ones that show. */
export function foundLayouts(s: GameState): { index: number; neighbour: Neighbour; layout: VillageLayout }[] {
  return s.neighbours.flatMap((neighbour, index) => (neighbour.foundOn === undefined || neighbour.x < 0 ? [] : [{ index, neighbour, layout: villageLayout(s, index) }]));
}

function weighted(rng: () => number, weights: Record<string, number>): string {
  const entries = Object.entries(weights);
  let at = rng() * entries.reduce((sum, [, w]) => sum + w, 0);
  return entries.find(([, w]) => (at -= w) < 0)?.[0] ?? entries[0][0];
}

/** A box `w` by `h` standing `off` from the point `p`, its front (local -y) towards it and its back along `n`. */
const facing = (p: Pt, n: Pt, w: number, h: number, off: number): Obb => ({
  x: p[0] + n[0] * (off + h / 2),
  y: p[1] + n[1] * (off + h / 2),
  rot: Math.atan2(-n[0], n[1]),
  w,
  h,
});
/** A box on another's ground, `x` to the side and `z` back from its middle, turned with it. */
export const within = (o: Obb, x: number, z: number, w: number, h: number): Obb => {
  const [c, s] = [Math.cos(o.rot), Math.sin(o.rot)];
  return { x: o.x + x * c - z * s, y: o.y + x * s + z * c, rot: o.rot, w, h };
};

/** A place beside a lane: the point on its middle line, the way along it and the way off to one side. */
interface Spot {
  p: Pt;
  tangent: Pt;
  normal: Pt;
}

function layOut(map: GameMap, n: Neighbour, index: number): VillageLayout {
  const rng = createRng(textHash(n.name) ^ (map.seed ?? 0));
  const R = n.radius;
  let id = -10000 * (index + 1);
  const nextId = () => --id;

  const onLand = ([x, y]: Pt) => x > 0.5 && y > 0.5 && x < map.width - 0.5 && y < map.height - 0.5 && !inWater(map, x, y) && !inRegion(map, 'clay', x, y);

  // The plan, turned and mirrored whichever way keeps its lanes driest and most level.
  const name = weighted(rng, data.plansOf[n.culture] as Record<string, number>);
  const plan = PLANS[name];
  const first = rng() * Math.PI * 2;
  let best = { score: Infinity, place: (p: Pt): Pt => p, lanes: [] as Pt[][] };
  for (let k = 0; k < TURNS * 2; k++) {
    const a = first + (Math.floor(k / 2) * Math.PI * 2) / TURNS;
    const flip = k % 2 ? -1 : 1;
    const place = ([x, y]: Pt): Pt => [n.x + (x * Math.cos(a) - y * flip * Math.sin(a)) * R, n.y + (x * Math.sin(a) + y * flip * Math.cos(a)) * R];
    const lanes = plan.lanes.map((lane) => samplePath(lane.map(place), balance.paths.sampleStep));
    let score = onLand(place(plan.green)) ? 0 : 40;
    for (const lane of lanes)
      for (let i = 0; i < lane.length; i += 2) {
        if (!onLand(lane[i])) score += 4;
        if (i) score += Math.abs(naturalHeight(map, ...lane[i]) - naturalHeight(map, ...lane[i - 2]));
      }
    if (score < best.score) best = { score, place, lanes };
  }
  const green = best.place(plan.green);

  // Where water cuts a lane it stops on the bank, clear of it, and goes on across.
  const lanes: Path[] = [];
  const dryLane = ([x, y]: Pt) => [[0, 0], [HALF, 0], [-HALF, 0], [0, HALF], [0, -HALF]].every(([dx, dy]) => onLand([x + dx, y + dy]));
  for (const lane of best.lanes) {
    let run: Pt[] = [];
    const finish = () => {
      if ((run.length - 1) * balance.paths.sampleStep >= MIN_LANE) lanes.push({ id: nextId(), width: balance.paths.width, points: run.filter((_, i) => i % 3 === 0 || i === run.length - 1) });
      run = [];
    };
    for (const p of lane) {
      if (dryLane(p)) run.push(p);
      else finish();
    }
    finish();
  }
  const lines = lanes.map(laidSamples);

  const taken: Obb[] = [];
  const pieces: VillagePiece[] = [];
  const plots: Plot[] = [];
  const fenced: Obb[] = [];

  /** Whether a box comes within `gap` of one taken already. Most do, so the near and the far are told by their middles alone. */
  const crowded = (o: Obb, gap: number): boolean => {
    const [far, near] = [Math.hypot(o.w, o.h) / 2 + gap, Math.min(o.w, o.h) / 2];
    return taken.some((t) => {
      const d = (t.x - o.x) ** 2 + (t.y - o.y) ** 2;
      if (d < (near + Math.min(t.w, t.h) / 2) ** 2) return true;
      return d < (far + Math.hypot(t.w, t.h) / 2) ** 2 && obbOverlap(o, t, gap);
    });
  };
  /** Whether a box is free: on the village's own dry ground, off the lanes, apart from the rest and level enough. */
  const free = (o: Obb, gap: number, level: number): boolean => rise(o, gap) <= level;
  /** How much the land rises under a box, or NaN where the box cannot stand. */
  const rise = (o: Obb, gap: number): number => {
    const corners = obbCorners(o);
    if (corners.some(([x, y]) => (x - n.x) ** 2 + (y - n.y) ** 2 > R * R) || crowded(o, gap)) return NaN;
    // Only the stretch of lane close by is measured.
    const near = Math.hypot(o.w, o.h) / 2 + HALF + VERGE + balance.paths.sampleStep;
    if (lines.some((line) => {
      const close = line.filter(([x, y]) => Math.abs(x - o.x) < near && Math.abs(y - o.y) < near);
      return close.length > 0 && obbPolylineDistance(o, close) < HALF + 0.03;
    })) return NaN;
    const steps = Math.max(2, Math.ceil(Math.max(o.w, o.h) / 0.5));
    for (let i = 0; i <= steps; i++)
      for (let j = 0; j <= steps; j++) {
        const at = within(o, (i / steps - 0.5) * o.w, (j / steps - 0.5) * o.h, 0, 0);
        if (!onLand([at.x, at.y])) return NaN;
      }
    const heights = [...corners, [o.x, o.y] as Pt].map((p) => naturalHeight(map, ...p));
    return Math.max(...heights) - Math.min(...heights);
  };
  const add = (kind: VillagePiece['kind'], o: Obb, more: Partial<VillagePiece> = {}): VillagePiece => {
    const p: VillagePiece = { id: nextId(), kind, x: o.x, y: o.y, rot: o.rot, w: o.w, h: o.h, ...more };
    pieces.push(p);
    if (!more.inside) taken.push(o);
    return p;
  };
  /** Puts a thing on the first free box, on level ground before sloping; `others` are only looked at when none of `boxes` will do. */
  const put = (kind: VillagePiece['kind'], boxes: Obb[], gap = SPACE, levels = LEVEL, others?: () => Obb[]): Obb | undefined => {
    for (const list of others ? [() => boxes, others] : [() => boxes]) {
      const all = list();
      // Each box is measured once, however many levels it is weighed against.
      const rises: number[] = [];
      for (const level of levels) {
        const o = all.find((b, i) => (rises[i] ??= rise(b, gap)) <= level);
        if (!o) continue;
        add(kind, o);
        return o;
      }
    }
    return undefined;
  };
  const away = (o: { x: number; y: number }) => Math.hypot(o.x - green[0], o.y - green[1]);

  // Every place beside a lane, nearest the green first.
  const spots: Spot[] = lines
    .flatMap((line) =>
      line.flatMap((p, i) => {
        const [a, b] = [line[Math.max(0, i - 1)], line[Math.min(line.length - 1, i + 1)]];
        const len = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
        const tangent: Pt = [(b[0] - a[0]) / len, (b[1] - a[1]) / len];
        return [1, -1].map((side): Spot => ({ p, tangent, normal: [-tangent[1] * side, tangent[0] * side] }));
      }),
    )
    .sort((a, b) => away({ x: a.p[0], y: a.p[1] }) - away({ x: b.p[0], y: b.p[1] }));
  const beside = (w: number, h: number, off = VERGE, at = spots) => at.flatMap((q) => BACK.map((back) => facing(q.p, q.normal, w, h, HALF + off + back)));
  const outward = [...spots].reverse();
  const sparse = spots.filter((_, i) => i % 5 === 0);
  /** Places anywhere on the village's ground, each squared up with the lane nearest it. */
  const anywhere = (w: number, h: number, near: Pt, from: number, to: number, tries = 260): Obb[] =>
    Array.from({ length: tries }, () => {
      const a = rng() * Math.PI * 2;
      const r = from + Math.sqrt(rng()) * (to - from);
      const [x, y] = [near[0] + Math.cos(a) * r, near[1] + Math.sin(a) * r];
      let lane: Spot | undefined;
      let least = Infinity;
      for (const q of sparse) {
        const d = (q.p[0] - x) ** 2 + (q.p[1] - y) ** 2;
        if (d < least) [lane, least] = [q, d];
      }
      const side = lane && (x - lane.p[0]) * lane.normal[0] + (y - lane.p[1]) * lane.normal[1] < 0 ? -1 : 1;
      return { x, y, rot: lane ? Math.atan2(-lane.normal[0] * side, lane.normal[1] * side) : 0, w, h };
    });
  const isOnGreen = (o: Obb) => away(o) < R * 0.24;

  // The church in its yard, looking onto the green; smaller where a full-sized one has no room.
  const churches = balance.cultures.identityChurches[n.culture] as BuildingKind[];
  const church = churches[textHash(n.name) % churches.length];
  for (const [scale, wide] of [[1, 1.1], [0.85, 0.9], [0.7, 0.7], [0.6, 0.3], [0.45, 0.2]].slice(n.size === 'small' ? 1 : 0)) {
    // A Saxon church brings its own ring wall, with only a strip of graves outside it.
    const room = n.culture === 'saxon' ? wide / 2 : wide;
    const [w, h] = BUILDING_SPECS[church].size.map((v) => v * scale);
    // Never on the green itself, which stays open.
    const offGreen = (boxes: Obb[]) => boxes.filter((o) => !obbOverlap(o, { x: green[0], y: green[1], rot: 0, w: R * 0.2, h: R * 0.2 }));
    const yard = put('churchyard', offGreen(beside(w + room, h + room)), SPACE, scale > 0.8 ? LEVEL.slice(0, 2) : LEVEL, () => (scale < 0.65 ? offGreen(anywhere(w + room, h + room, [n.x, n.y], 0, R)) : []));
    if (!yard) continue;
    add(church, { ...yard, w, h }, { inside: true });
    break;
  }

  // The green: an old linden, benches looking at it, flower beds, and a maypole where there is room.
  const size = (kind: BuildingKind) => BUILDING_SPECS[kind].size;
  const onGreen = (w: number, h: number, to = R * 0.24) => anywhere(w, h, green, 0, to).sort((a, b) => away(a) - away(b));
  const centre = put('linden', [{ x: green[0], y: green[1], rot: 0, w: 0.8, h: 0.8 }, ...onGreen(0.8, 0.8)], 0.05) ?? { x: green[0], y: green[1] };
  const round = (w: number, h: number) =>
    Array.from({ length: 48 }, (_, k) => {
      const a = (k * 5 * Math.PI) / 24;
      const out: Pt = [Math.cos(a), Math.sin(a)];
      // A bench's back is on its local -y, so it is turned to look inwards.
      return [0.55, 0.75, 1].map((d) => facing([centre.x + out[0] * d, centre.y + out[1] * d], out, w, h, 0));
    }).flat();
  for (let k = n.size === 'small' ? 1 : 2; k > 0; k--) {
    put('flowerBed', [...round(...size('flowerBed')), ...onGreen(...size('flowerBed'), R * 0.35)], 0.05);
    put('bench', [...round(...size('bench')).map((o) => ({ ...o, rot: o.rot + Math.PI })), ...onGreen(...size('bench'), R * 0.35)], 0.05);
  }
  if (n.size !== 'small') put('maypole', onGreen(...size('maypole'), R * 0.35).filter(isOnGreen), 0.05);
  put('noticeBoard', [...beside(...size('noticeBoard'), 0.05)], 0.05);
  put('well', beside(...size('well')));

  // The name at the end of the longest lane, square to it; a cross by the road at another end.
  const across = (w: number, h: number) => outward.map((q) => ({ x: q.p[0] + q.normal[0] * (HALF + 0.12 + w / 2), y: q.p[1] + q.normal[1] * (HALF + 0.12 + w / 2), rot: Math.atan2(-q.tangent[0], q.tangent[1]), w, h }));
  const signSize: [number, number] = [Math.max(0.8, n.name.length * 0.09 + 0.3), 0.3];
  const sign = put('villageSign', across(...signSize), 0.05);
  const crosses = beside(...size('waysideCross'), 0.1, outward);
  put('waysideCross', [...crosses.filter((o) => !sign || Math.hypot(o.x - sign.x, o.y - sign.y) > R * 0.8), ...crosses], 0.05);

  // The farm buildings it would like, what it is known for first.
  const wanted = [0, 1, 2, 3].flatMap((k) => [data.bySpecialty[n.specialty][k], data.byCulture[n.culture][k], data.common[k]]).filter(Boolean) as BuildingKind[];
  const outbuilding = (kind: BuildingKind) => {
    const levels = LEVEL.slice(0, 2);
    if (!FIELDS.has(kind)) return put(kind, beside(...size(kind), 0.2, outward), SPACE, levels, () => anywhere(...size(kind), [n.x, n.y], R * 0.35, R));
    // Fields lie behind the houses, smaller where the land is tight.
    for (const shrink of kind === 'goosePen' || kind === 'clayPit' ? [1] : [1, 0.75, 0.6]) {
      const [w, h] = size(kind).map((v) => v * shrink);
      const o = put(kind, anywhere(w, h, [n.x, n.y], R * 0.45, R).sort((a, b) => away(b) - away(a)), 0.2, levels);
      if (o && FENCED.has(kind)) fenced.push(o);
      if (o) return o;
    }
    return undefined;
  };
  // A field first, out at the edge: after the houses there may be no room for one.
  if (!outbuilding('field')) put('field', anywhere(1.6, 1.6, [n.x, n.y], R * 0.3, R, 500), 0.1);

  // Houses, gable to the lane, thickest round the green.
  const gap = data.plotGap[n.culture];
  const loose = n.culture === 'romanian' ? 1.6 : 0.3;
  const byRoom = spots.map((q) => ({ q, at: away({ x: q.p[0], y: q.p[1] }) + rng() * loose })).sort((a, b) => a.at - b.at).map(({ q }) => q);
  const houses = data.houses[n.size];
  for (const level of LEVEL.slice(1)) {
    for (const depth of n.size === 'small' ? [2.6, 2] : [3.2, 2.6, 2]) {
      for (const q of byRoom) {
        if (plots.length >= houses) break;
        const w = 1.5 + Math.round(rng() * 3) / 10;
        const o = beside(w, depth, VERGE, [q]).find((b) => free(b, gap, level));
        if (o) settle(o, depth);
      }
    }
    // Steeper ground only when hardly anyone found level ground.
    if (plots.length >= FEWEST) break;
  }
  // Where the lanes are full, a house or two stands back from them.
  for (const o of plots.length < FEWEST ? anywhere(1.5, 2, green, 0, R, 400) : []) if (plots.length < FEWEST && free(o, gap, LEVEL[1])) settle(o, 2);

  function settle(o: Obb, depth: number): void {
    const k = plots.length;
    const roll = rng();
    const large = depth > 3 && roll < (n.culture === 'saxon' ? 0.45 : 0.2);
    const house: HouseOptions = {
      size: large ? 'large' : 'small',
      roof: rng() < (n.culture === 'saxon' ? 0.8 : 0.35) ? 'shingle' : 'thatch',
      porch: rng() < 0.5,
      shutters: SHUTTER_COLOURS[Math.floor(rng() * SHUTTER_COLOURS.length)],
      gate: rng() < 0.4,
    };
    const all = balance.decor.order[n.culture] as DecorKind[];
    const decor = all.slice(0, 1 + Math.floor(rng() * 4)).filter((d) => d !== 'washingLine' || depth > 2);
    taken.push(o);
    plots.push({ id: nextId(), ...o, pathId: 0 });
    const middle = -o.h / 2 + BUILDING_SPECS.house.size[1] / 2;
    const home = add('house', within(o, 0, middle, ...BUILDING_SPECS.house.size), { inside: true, house, plotWidth: o.w, plotDepth: o.h, decor });
    // Flowers under the street windows, and something at work in the yard behind.
    const l = houseLayout(home);
    if (k % 2 === 0) add('flowers', within(o, l.centre, middle + (PLOT_FRONT + l.front) / 2, 0.36, 0.2), { inside: true });
    if (large || depth < 2.5) return;
    const yard = (['haystack', 'woodpile', 'beehives', 'vegetables', 'cart'] as const)[Math.floor(rng() * 5)];
    const [w, h] = PROP_SIZES[yard];
    add(yard, within(o, 0.05, o.h / 2 - h / 2 - 0.12, w, h), { inside: true });
  }

  // The rest of the farm buildings, then the goods the village is known for.
  let left = data.outbuildings[n.size];
  for (const kind of wanted) if (left > 0 && outbuilding(kind)) left--;
  const stack = data.stacks[n.specialty] as PropKind;
  for (let k = n.size === 'small' ? 2 : 4; k > 0; k--) put(stack, beside(...PROP_SIZES[stack], 0.15, byRoom), SPACE, LEVEL, () => anywhere(...PROP_SIZES[stack], [n.x, n.y], 0, R));

  // Last, whatever fits the gaps along the lanes: lindens, benches, flower beds, a cart left standing.
  const gaps = [...spots].map((q) => ({ q, at: rng() })).sort((a, b) => a.at - b.at).map(({ q }) => q);
  const trees = Math.round(R * 1.2);
  for (let k = 0; k < trees; k++) put('linden', beside(0.8, 0.8, 0.05, gaps.slice((k * 7) % gaps.length)), 0.3, LEVEL, () => anywhere(0.6, 0.6, [n.x, n.y], 0, R, 60));
  put('cart', beside(...PROP_SIZES.cart, 0.05, gaps), 0.05);
  for (let k = 0; k < Math.round(R / 2); k++) {
    put('flowers', beside(...PROP_SIZES.flowers, 0.02, gaps.slice((k * 11) % gaps.length)), 0.4);
    if (k % 2) put('bench', beside(...size('bench'), 0.05, gaps.slice((k * 5) % gaps.length)).map((o) => ({ ...o, rot: o.rot + Math.PI })), 0.05);
  }
  // Every village has these, however little room its lanes left.
  for (const kind of ['bench', 'flowerBed', 'well', 'noticeBoard'] as const) if (!pieces.some((p) => p.kind === kind)) put(kind, anywhere(...size(kind), green, 0, R, 400), 0.05);

  return { plan: name, lanes, plots, pieces, fenced };
}

