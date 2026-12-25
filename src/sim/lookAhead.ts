import { isGone } from './away';
import { isIndoors } from './bedtime';
import { greenDressOn } from './greenLayout';
import { homePoint, wakesAt, wayTo, yardOf } from './orders';
import { workplaceOf } from './positions';
import type { GameState, Villager } from './state';
import { layAhead, strolls, withoutSeeing } from './stroll';

/**
 * Searching for a way takes milliseconds, and at dusk and at dawn everyone needs a new one at the same moment. These work
 * out one villager's ahead of time, for the store to ask a little every frame. The ways are remembered (`routeBetween`), so
 * nothing here decides anything: whatever is not looked up ahead, or changes after, is found when it is needed.
 */

/** Whether they are walking about their work, so that where they will be at dusk is not known yet. */
function onTheMove(v: Villager): boolean {
  const leg = v.task?.type === 'gather' ? v.task.leg : v.round?.leg;
  return leg === 'out' || leg === 'back' || (v.paving !== undefined && v.paving.t < 1);
}

/** Finds the ways this villager will take this evening, from where they are now or their stroll will end. */
export function lookToEvening(s: GameState, v: Villager): void {
  if (isGone(s, v.id) || onTheMove(v)) return;
  withoutSeeing(s, v.id, () => isIndoors(s, v, 1));
}

/** Whether something is put up on the green or taken down overnight, after a festival say: every way is then searched for afresh. */
function greenChanges(s: GameState): boolean {
  return s.buildings.some((b) => b.kind === 'green' && b.done) && greenDressOn(s) !== greenDressOn({ day: s.day + 1, festival: s.festival });
}

/** Finds the way to work tomorrow morning, or lays out tomorrow's stroll. For when tonight's camps are settled. */
export function lookToMorning(s: GameState, v: Villager): void {
  // An order, or a walk that runs on into the morning, has a route of its own.
  if (isGone(s, v.id) || v.task || v.lead || v.tent || v.stay || greenChanges(s)) return;
  const yard = yardOf(s, v);
  let to = yard;
  if (strolls(v)) layAhead(s, v, yard);
  else {
    const work = workplaceOf(s, v);
    const home = homePoint(s, v);
    if (work[0] !== home[0] || work[1] !== home[1]) to = work;
  }
  // Tonight's camp is no longer where they wake.
  wayTo(s, wakesAt(s, { ...v, camp: undefined }) ?? yard, to);
}
