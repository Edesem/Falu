import balance from './balance.json';
import { createRng } from './rng';
import { sheepSpotProblem } from './nodes';
import type { GameState } from './state';

const W = balance.nodes.sheep;
/** Turns to try when the way ahead is shut, nearest the heading first. */
const TURNS = [0, 0.5, -0.5, 1, -1, 1.6, -1.6, 2.3, -2.3, Math.PI];

/** A heading for the day that turns slowly: each `turnDays` stretch has its own random direction and the days between blend them. */
function headingOn(day: number, seed: number): number {
  const at = (k: number) => createRng(seed ^ (0x5ee9 + k * 7919))() * Math.PI * 2;
  const k = Math.floor(day / W.turnDays);
  const t = (day % W.turnDays) / W.turnDays;
  const a = at(k);
  const diff = ((at(k + 1) - a + Math.PI * 3) % (Math.PI * 2)) - Math.PI;
  return a + diff * t;
}

/** Side-steps a sheep tries when the flock's step is shut to it: a bent step first, then half of it. */
const SIDESTEPS: [number, number][] = [[0, 1], [0.6, 0.8], [-0.6, 0.8], [1.2, 0.6], [-1.2, 0.6], [0, 0.5]];

/**
 * Moves the whole flock a short way, all in the same direction, as the day ends. A sheep somebody is working stays put.
 * The flock picks the heading that lets most of it through (turning aside from water, buildings and unexplored land);
 * a sheep the step is shut to side-steps, and one that has fallen behind hurries after the rest.
 * Each sheep keeps where it was in `fromX/fromY` for the view to glide from.
 */
export function wanderFlock(state: GameState): void {
  const flock = state.nodes.filter((n) => n.kind === 'sheep');
  if (flock.length === 0) return;
  for (const n of flock) {
    n.fromX = n.x;
    n.fromY = n.y;
  }
  const busy = new Set(state.villagers.flatMap((v) => (v.task?.type === 'gather' ? [v.task.nodeId] : [])));
  const free = flock.filter((n) => !busy.has(n.id));
  const base = headingOn(state.day, state.rngSeed);
  // Flock-mates who are about to walk do not shut a heading: they will have left their spot.
  const still = { ...state, nodes: state.nodes.filter((n) => !free.includes(n)) };
  const step = W.wanderPerDay;
  let heading = base;
  let most = -1;
  for (const turn of TURNS) {
    const a = base + turn;
    const through = free.filter((n) => !sheepSpotProblem(still, n.id, n.x + Math.cos(a) * step, n.y + Math.sin(a) * step)).length;
    if (through > most) {
      most = through;
      heading = a;
    }
    if (through === free.length) break;
  }
  if (most <= 0) return;
  const cx = free.reduce((s, n) => s + n.x, 0) / free.length;
  const cy = free.reduce((s, n) => s + n.y, 0) / free.length;
  // The sheep in front steps first, so that whoever follows finds its old spot free.
  const ahead = (n: (typeof free)[number]) => n.x * Math.cos(heading) + n.y * Math.sin(heading);
  for (const n of [...free].sort((a, b) => ahead(b) - ahead(a))) {
    const lost = Math.hypot(n.x - cx, n.y - cy) > W.flockRadius * 1.5;
    // A straggler heads for the middle of the flock, faster than the flock walks; the others follow the heading.
    const aim = lost ? Math.atan2(cy - n.y, cx - n.x) : heading;
    const pace = lost ? step * 1.5 : step;
    for (const [bend, share] of SIDESTEPS) {
      const a = aim + bend;
      const x = n.x + Math.cos(a) * pace * share;
      const y = n.y + Math.sin(a) * pace * share;
      if (sheepSpotProblem(state, n.id, x, y)) continue;
      n.x = x;
      n.y = y;
      n.heading = a;
      break;
    }
  }
}
