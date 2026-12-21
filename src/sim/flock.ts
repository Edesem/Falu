import balance from './balance.json';
import { createRng } from './rng';
import { sheepSpotProblem } from './nodes';
import type { GameState } from './state';

const W = balance.nodes.sheep;
/** Turns to try when the way ahead is shut, nearest the heading first. */
const TURNS = [0, 0.5, -0.5, 1, -1, 1.6, -1.6, 2.3, -2.3, Math.PI];

/** A heading for the day that turns slowly: each `turnDays` stretch has its own random direction and the days between blend them. */
function headingOn(day: number): number {
  const at = (k: number) => createRng(0x5ee9 + k * 7919)() * Math.PI * 2;
  const k = Math.floor(day / W.turnDays);
  const t = (day % W.turnDays) / W.turnDays;
  const a = at(k);
  const diff = ((at(k + 1) - a + Math.PI * 3) % (Math.PI * 2)) - Math.PI;
  return a + diff * t;
}

/**
 * Moves the whole flock a short way, all in the same direction, as the day ends. A sheep somebody is working stays put, and
 * so does one that cannot go (water, a building, unexplored land); the rest turn aside when the way ahead is shut.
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
  const base = headingOn(state.day);
  let best: { turn: number; moves: [number, number][] } | undefined;
  for (const turn of TURNS) {
    const a = base + turn;
    const dx = Math.cos(a) * W.wanderPerDay;
    const dy = Math.sin(a) * W.wanderPerDay;
    const moves: [number, number][] = [];
    for (const n of free) if (!sheepSpotProblem(state, n.id, n.x + dx, n.y + dy)) moves.push([dx, dy]);
    if (!best || moves.length > best.moves.length) best = { turn, moves };
    if (moves.length >= free.length * 0.8) break;
  }
  if (!best || best.moves.length === 0) return;
  const a = base + best.turn;
  const dx = Math.cos(a) * W.wanderPerDay;
  const dy = Math.sin(a) * W.wanderPerDay;
  for (const n of free) {
    if (sheepSpotProblem(state, n.id, n.x + dx, n.y + dy)) continue;
    n.x += dx;
    n.y += dy;
    n.heading = a;
  }
}
