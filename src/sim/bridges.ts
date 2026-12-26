/**
 * Bridges over rivers. A bridge is a building whose box is its deck: `w` runs from bank to bank (along `rot`), `h` across it.
 * The river it is put over decides how long it has to be; the player may make it longer and wider. Once it is finished its
 * deck lies on the map (`decks.ts`), where the ways, the paths and the view find it.
 */
import balance from './balance.json';
import { addBuilding, canAfford, cutOffProblem, siteProblem } from './building';
import { pathCrossings, streamCrossings } from './crossings';
import { perkedCost } from './cultures';
import { decksWithout, layDeck } from './decks';
import { localToWorld, pointInObb, type Obb, type Pt } from './geom';
import { landJoins } from './landmass';
import type { BridgeDeck, Building, BuildingSpec, Stream } from './map';
import { endTask } from './orders';
import { pathSamples, strandedWithout } from './paths';
import { RESOURCES, type GameState, type Resources, type Villager } from './state';
import { inStream, nearestOnStream } from './streams';
import { distanceToWater, inWater } from './world';

const B = balance.bridge;
/** How far the deck reaches on to the bank at each end. */
const OVER = balance.paths.deck.over;
/** Read from the data itself: this file can be loaded before `map.ts` has its specs ready. */
const SPEC = balance.buildings.bridge as unknown as BuildingSpec;

const round3 = (v: number) => Math.round(v * 1000) / 1000 + 0;
const clamp = (v: number, min: number, max: number) => Math.min(max, Math.max(min, v));

/** What the player chooses about a bridge: how wide it is, and how much longer than the river asks for. */
export interface BridgeSize {
  width?: number;
  longer?: number;
}

/** The size chosen, by whole steps longer or wider (negative is shorter, narrower), as far as a bridge can go. */
export function steppedSize({ width = SPEC.size[1], longer = 0 }: BridgeSize, steps: { longer?: number; wider?: number }): Required<BridgeSize> {
  return {
    width: round3(clamp(width + (steps.wider ?? 0) * B.width.step, B.width.min, B.width.max)),
    longer: round3(clamp(longer + (steps.longer ?? 0) * B.length.step, 0, B.length.extra)),
  };
}

type Deck = Pick<Obb, 'w' | 'h'>;

/** How much deck there is, against the usual bridge that `balance.buildings.bridge` prices. */
const share = ({ w, h }: Deck) => (w * h) / (SPEC.size[0] * SPEC.size[1]);

/** What a bridge of this size costs this village. */
export function bridgeCost(state: GameState, deck: Deck): Partial<Resources> {
  const cost: Partial<Resources> = {};
  for (const r of RESOURCES) if (SPEC.cost[r]) cost[r] = Math.round(SPEC.cost[r]! * share(deck));
  return perkedCost(state, cost);
}

const bridgePoints = (deck: Deck) => Math.round(SPEC.buildPoints * share(deck));

const rivers = (state: Pick<GameState, 'map'>): Stream[] => (state.map.streams ?? []).filter((s) => s.kind === 'river');

/** Whether one end of a deck (`side` +1 or -1 of its middle) rests on the bank over the whole of its width, with a dry step beyond it. */
function endRests(state: Pick<GameState, 'map'>, box: Obb, side: 1 | -1): boolean {
  for (let along = box.w / 2 - OVER; along <= box.w / 2 + B.step; along += 0.2) {
    for (const across of [-box.h / 2, 0, box.h / 2]) {
      const [x, y] = localToWorld(box, along * side, across);
      if (distanceToWater(state.map, x, y, B.bank * 2) < B.bank) return false;
    }
  }
  return true;
}

/** The turn the player dialled in, kept near enough to square across: from 45 degrees one way on round to 45 the other. */
function slant(turn: number): number {
  const quarter = Math.PI / 2;
  const t = (((turn + quarter / 2 + 1e-6) % quarter) + quarter) % quarter;
  return t - quarter / 2;
}

/** The bridge a click at (x, y) would start: square across the nearest river (or `turn` from square), from bank to bank. Changes nothing. */
export function planBridge(state: GameState, x: number, y: number, turn: number, { width = SPEC.size[1], longer = 0 }: BridgeSize = {}): { box: Obb; problem: string | null } {
  const h = round3(clamp(width, B.width.min, B.width.max));
  let best: { river: Stream; near: ReturnType<typeof nearestOnStream> } | undefined;
  for (const river of rivers(state)) {
    const near = nearestOnStream(river, x, y);
    if (near.dist - near.half <= B.reach && (!best || near.dist < best.near.dist)) best = { river, near };
  }
  if (!best) return { box: { x, y, rot: round3(turn), w: SPEC.size[0], h }, problem: 'A bridge must go over a river' };
  const { river, near } = best;
  // The way the river runs, over a stretch rather than the one short segment.
  const a = river.points[Math.max(0, near.index - 1)];
  const b = river.points[Math.min(river.points.length - 1, near.index + 2)];
  const rot = round3(Math.atan2(b[1] - a[1], b[0] - a[0]) - Math.PI / 2 + slant(turn));
  const [px, py] = near.point;
  /** How far from the middle of the river the deck runs before it has the bank under it. */
  const reach = (side: 1 | -1): number | null => {
    for (let half = 0; half <= B.length.max; half += 0.05) if (endRests(state, { x: px, y: py, rot, w: 2 * (half + OVER), h }, side)) return half;
    return null;
  };
  const [back, on] = [reach(-1), reach(1)];
  const boxAt = (from: number, to: number): Obb => {
    const [cx, cy] = localToWorld({ x: px, y: py, rot }, (to - from) / 2, 0);
    return { x: round3(cx), y: round3(cy), rot, w: round3(from + to + 2 * OVER + clamp(longer, 0, B.length.extra)), h };
  };
  if (back === null || on === null || back + on + 2 * OVER > B.length.max) return { box: boxAt(near.half, near.half), problem: 'The river is too wide for a bridge here' };
  const box = boxAt(back, on);
  return { box, problem: bridgeProblem(state, box) ?? cutOff(state, box) };
}

/** Why a deck cannot lie here, or null. */
function bridgeProblem(state: GameState, box: Obb): string | null {
  if (box.w > B.length.max + B.length.extra + 1e-6) return 'A bridge cannot be longer than that';
  if (!endRests(state, box, 1) || !endRests(state, box, -1)) return 'Both ends of a bridge must rest on dry land';
  return siteProblem(state, box, SPEC.rule);
}

/** Why nobody could walk to either end of it to build it, or null. */
function cutOff(state: GameState, box: Obb): string | null {
  const ends = ([-1, 1] as const).map((side) => localToWorld(box, (box.w / 2) * side, 0));
  const problems = ends.map(([x, y]) => cutOffProblem(state, x, y));
  return problems.every((p) => p !== null) ? problems[0] : null;
}

/** Adds a bridge on a box, with nothing checked or paid for. */
export function addBridge(state: GameState, box: Obb, opts: { done?: boolean; paid?: Partial<Resources> } = {}): Building {
  const b = addBuilding(state, 'bridge', box, { ...opts, size: [box.w, box.h], points: bridgePoints(box) });
  if (b.done) layDeck(state.map, b);
  return b;
}

const take = (state: GameState, cost: Partial<Resources>) => {
  for (const r of RESOURCES) state.resources[r] -= cost[r] ?? 0;
};

/** Player starts a bridge: the materials are paid now, and the builders have to raise it. */
export function placeBridge(state: GameState, x: number, y: number, turn: number, size?: BridgeSize): string | null {
  const { box, problem } = planBridge(state, round3(x), round3(y), round3(turn), size);
  if (problem) return problem;
  const cost = bridgeCost(state, box);
  if (!canAfford(state, cost)) return 'Not enough materials';
  take(state, cost);
  addBridge(state, box, { paid: cost });
  return null;
}

/** Whether any path is carried over the water by the deck `now` and would not be by `then` (none: the bridge is gone). */
function dropsPath(state: GameState, now: Obb, then?: Obb): boolean {
  const others = decksWithout(state.map, (now as Building).id);
  return state.map.paths.some((path) =>
    pathSamples(path).some((p) => pointInObb(p, now) && !(then && pointInObb(p, then)) && rivers(state).some((s) => inStream(s, p[0], p[1])) && !others.some((d) => pointInObb(p, d))),
  );
}

const PATH_OVER = 'A path runs over this bridge: rub that out first';

/** What changing a bridge by whole steps of length and width comes to: its new size and what is paid (or, negative, given back). */
export function planResize(state: GameState, b: Building, steps: { longer?: number; wider?: number }): { box: Obb; cost: Partial<Resources>; problem: string | null } {
  const box: Obb = { x: b.x, y: b.y, rot: b.rot, w: round3(b.w + (steps.longer ?? 0) * B.length.step), h: round3(b.h + (steps.wider ?? 0) * B.width.step) };
  const [was, will] = [bridgeCost(state, b), bridgeCost(state, box)];
  const cost: Partial<Resources> = {};
  for (const r of RESOURCES) {
    const more = (will[r] ?? 0) - (was[r] ?? 0);
    // Only what was paid for it ever comes back.
    if (more) cost[r] = more > 0 ? more : -Math.min(-more, b.paid?.[r] ?? 0) + 0;
  }
  const others = { ...state, buildings: state.buildings.filter((o) => o !== b) };
  const problem =
    (box.h < B.width.min - 1e-6 && 'A bridge cannot be so narrow') ||
    (box.h > B.width.max + 1e-6 && 'A bridge cannot be so wide') ||
    bridgeProblem(others, box) ||
    (b.done && dropsPath(state, b, box) && PATH_OVER) ||
    (!canAfford(state, cost) && 'Not enough materials') ||
    null;
  return { box, cost, problem };
}

/** Makes a bridge (standing, or still a site) longer or shorter, wider or narrower, by whole steps, for the difference in price. */
export function resizeBridge(state: GameState, buildingId: number, steps: { longer?: number; wider?: number }): string | null {
  const b = state.buildings.find((o) => o.id === buildingId);
  if (b?.kind !== 'bridge') return 'No such bridge';
  const { box, cost, problem } = planResize(state, b, steps);
  if (problem) return problem;
  take(state, cost);
  const paid: Partial<Resources> = { ...b.paid };
  for (const r of RESOURCES) if (cost[r]) paid[r] = (paid[r] ?? 0) + cost[r]!;
  b.paid = paid;
  [b.w, b.h] = [box.w, box.h];
  b.required = bridgePoints(box);
  // What the builders have done of a site is kept, as a share of it.
  b.progress = b.done ? b.required : Math.min(b.progress, b.required * 0.99);
  if (b.done) layDeck(state.map, b);
  return null;
}

/** Whether someone is on this bridge, or is (or is headed) where only it leads to from the village's barn. */
function inUse(state: GameState, b: Building, bridges: BridgeDeck[], spotOf: (v: Villager) => Pt): boolean {
  const hall = state.buildings.find((o) => o.kind === 'villageHall');
  const [now, then] = [pathCrossings(state.map), pathCrossings({ ...state.map, bridges })];
  const cut = (at: Pt) => !!hall && landJoins(state.map, now, [hall.x, hall.y], at) && !landJoins(state.map, then, [hall.x, hall.y], at);
  return state.villagers.some((v) => {
    const at = spotOf(v);
    const to = v.task && 'x' in v.task ? ([v.task.x, v.task.y] as Pt) : null;
    return pointInObb(at, b) || cut(at) || (to !== null && cut(to));
  });
}

/** Takes a finished bridge down, unless a path runs over it, or someone or something across the water needs it. What was paid for it comes back. `spotOf` tells where each villager is now. */
export function removeBridge(state: GameState, buildingId: number, spotOf: (v: Villager) => Pt): string | null {
  const b = state.buildings.find((o) => o.id === buildingId);
  if (b?.kind !== 'bridge' || !b.done) return 'No such bridge';
  if (dropsPath(state, b)) return PATH_OVER;
  const bridges = decksWithout(state.map, b.id);
  const stranded = strandedWithout(state, { bridges });
  if (stranded) return stranded;
  if (inUse(state, b, bridges, spotOf)) return 'Someone is on this bridge or needs it to get home';
  for (const r of RESOURCES) state.resources[r] += Math.floor((b.paid?.[r] ?? 0) * balance.placement.cancelRefund);
  for (const v of state.villagers) if (v.task?.type === 'build' && v.task.buildingId === b.id) endTask(state, v);
  state.buildings = state.buildings.filter((o) => o !== b);
  state.map.bridges = bridges;
  // Deeds count what stands, as for a decoration.
  if (state.built.bridge) state.built.bridge -= 1;
  return null;
}

/** Saves from before bridges were built had one wherever a path ran through a river: each becomes a bridge that stands, paid for by nobody. */
export function bridgeOldPaths(state: GameState): void {
  for (const path of state.map.paths) {
    for (const river of rivers(state)) {
      for (const c of streamCrossings(pathSamples(path), river, path.width)) {
        const at: Pt = [c.x, c.y];
        if ((state.map.bridges ?? []).some((d) => pointInObb(at, d)) || !inWater(state.map, ...at)) continue;
        addBridge(state, { x: round3(c.x), y: round3(c.y), rot: round3(c.angle), w: round3(c.length + 2 * OVER), h: round3(clamp(path.width + balance.paths.deck.rails, B.width.min, B.width.max)) }, { done: true });
      }
    }
  }
}
