import { leaveWorkOn } from './dayHours';
import { giveUpWalk, replanFrom, roundSpot } from './orders';
import { pavingSpot } from './roadwork';
import { workplaceOf } from './positions';
import { inSolid } from './solid';
import type { GameState, Villager } from './state';

type Point = [number, number];

/** A move smaller than this is not seen. */
const NOTICEABLE = 0.05;

const at = ([x, y]: Point) => ({ x, y });

/**
 * Runs a change that moves work spots, doors and ways under people's feet (a building turned or moved). Whoever it
 * would move at once walks on from where they are drawn (`spotOf`) instead of jumping there.
 */
export function keepingSpots<T>(s: GameState, spotOf: (v: Villager) => Point, change: () => T, what = 'the turned building'): T {
  const before = s.villagers.map((v) => ({ v, spot: spotOf(v) }));
  const result = change();
  for (const { v, spot } of before) {
    const now = spotOf(v);
    if (Math.hypot(now[0] - spot[0], now[1] - spot[1]) > NOTICEABLE) walkOn(s, v, spot, what);
  }
  return result;
}

/** Sets whatever a villager is doing to start again from `from`, at the present moment. */
function walkOn(s: GameState, v: Villager, from: Point, what: string): void {
  const now = s.dayClock;
  const lead = { ...at(from), day: s.day, at: now };
  const t = v.task;
  if (t?.type === 'go') {
    if (!replanFrom(s, t, from)) {
      giveUpWalk(s, v, what);
      v.lead = lead;
    }
  } else if (t?.type === 'build') {
    t.lead = lead;
  } else if (t?.type === 'gather') {
    if (t.dusk) return; // the evening's walk home is from where they stopped
    // At the node with their spot walled off: they step round to the new one.
    if (t.leg === 'work') t.leg = 'out';
    t.legT = 0;
    t.from = at(from);
  } else if (v.paving) {
    v.paving.from = from;
    v.paving.t = 0;
    const [x, y] = pavingSpot(s, v);
    if (Math.hypot(x - from[0], y - from[1]) > NOTICEABLE) v.lead = lead;
  } else if (v.round && !v.round.dusk && now < leaveWorkOn(s.day)) {
    const r = v.round;
    const [x, y] = roundSpot(s, r);
    if (Math.hypot(x - from[0], y - from[1]) <= NOTICEABLE) return;
    r.t = 0;
    if (r.leg === 'out') r.from = from;
    else if (r.leg === 'back') r.at = from;
    else {
      // Their place is inside the turned walls now.
      r.from = from;
      r.at = inSolid(s.buildings, ...r.at) ? workplaceOf(s, v) : r.at;
      r.leg = 'out';
    }
  } else v.lead = lead;
}
