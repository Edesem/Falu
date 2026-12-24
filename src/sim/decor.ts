import { styleOf } from './regionalStyles';
import balance from './balance.json';
import type { Building } from './map';
import { activeFamilies, type GameState } from './state';
import { familyMood } from './winter';

/** What a family adds to its house, in the order each culture adds them (`balance.decor.order`). */
export const DECOR_KINDS = ['windowFlowers', 'shutters', 'gate', 'fruitTree', 'washingLine'] as const;
export type DecorKind = (typeof DECOR_KINDS)[number];

const D = balance.decor;
/** Pride can run one item past the last decoration, so a single bad day never takes a finished one. */
const MAX_PRIDE = D.daysPerItem * (DECOR_KINDS.length + 1);

/** The finished house a family lives in. */
export function familyHouse(state: GameState, familyId: number): Building | undefined {
  return state.buildings.find((b) => b.kind === 'house' && b.done && b.familyId === familyId);
}

/** The decorations a house wears now, in the order they were added. */
export function decorationsOf(_state: GameState, b: Building): DecorKind[] {
  const n = Math.min(DECOR_KINDS.length, Math.floor((b.pride ?? 0) / D.daysPerItem));
  if (!n) return [];
  const order = (b.prideCulture && D.order[b.prideCulture]) || DECOR_KINDS;
  return order.slice(0, n) as DecorKind[];
}

/**
 * Once a day: a content family stores up a day of pride in its house, and each `daysPerItem` days adds a decoration.
 * A worried family (cold, hungry, in want of something) loses it at `fadePerDay`, so a decoration takes longer to fade
 * than to earn and a bad stretch never strips the house at once. Empty houses keep what they have.
 */
export function updateDecor(state: GameState): void {
  for (const f of activeFamilies(state)) {
    const h = familyHouse(state, f.id);
    if (!h) continue;
    // A new family does not inherit the last family's pride: the house starts bare in its own culture.
    if (h.prideFamily !== f.id) {
      h.pride = 0;
      h.prideFamily = f.id;
      h.prideCulture = f.culture;
    }
    // Kept on the house, so it keeps its people's look once they are gone.
    h.prideStyle = styleOf(state, f);
    const content = familyMood(state, f).mood === 'content' && f.hardshipDays === 0;
    const pride = (h.pride ?? 0) + (content ? 1 : -D.fadePerDay);
    h.pride = Math.max(0, Math.min(MAX_PRIDE, pride));
  }
}
