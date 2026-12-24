/**
 * The village's own geese (design doc "St Martin's Day"): a goose pen raises them by itself, faster with a child to mind
 * them. They are for St Martin's table only: not food, not sold, and they bring no fame.
 */
import balance from './balance.json';
import { calendarOf } from './calendar';
import { ageGroupOf, type GameState } from './state';

const G = balance.geese;

/** How many geese one pen holds. */
export const geesePerPen = G.perPen;

/** A day's growth, up to what the finished pens hold. A larger stock than that is left as it is. */
export function growGeese(state: GameState): void {
  if (calendarOf(state.day).season === 'winter') return;
  const room = geesePerPen * state.buildings.filter((b) => b.kind === 'goosePen' && b.done).length;
  const have = state.products.geese ?? 0;
  if (have >= room) return;
  const minded = state.villagers.some((v) => ageGroupOf(v) === 'child');
  // Rounded to hundredths: a day's share added over and over must still come to whole birds.
  state.products.geese = Math.min(room, Math.round((have + (minded ? G.perDay : G.withoutChild)) * 100) / 100);
}
