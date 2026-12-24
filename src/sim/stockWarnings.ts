/**
 * What the village is running short of, so that market day can say so before the coins are spent on something else.
 */
import balance from './balance.json';
import { storageCap } from './building';
import { calendarOf } from './calendar';
import { BUILDING_SPECS } from './map';
import { marketGoods, type Good } from './market';
import type { GameState, Resource } from './state';
import { dailyDelta } from './tick';
import { winterFoodNeed, winterWoodNeed } from './winter';
import { stockOf } from './workshops';

export interface LowStock {
  good: Good;
  have: number;
  /** Why it counts as low, in words that finish "Wood: ...". */
  why: string;
}

const WINTER = { food: winterFoodNeed, wood: winterWoodNeed };

/** What the winter still ahead (autumn) or left (winter) takes of food or wood; nothing in the other seasons. */
function winterNeed(state: GameState, good: Good): number {
  const { season } = calendarOf(state.day);
  if (!Object.hasOwn(WINTER, good) || (season !== 'autumn' && season !== 'winter')) return 0;
  const days = balance.daysPerSeason;
  const left = season === 'winter' ? (days - (state.day % days)) / days : 1;
  return Math.round(WINTER[good as keyof typeof WINTER](state) * left);
}

export function lowStocks(state: GameState): LowStock[] {
  const delta: Record<string, number> = dailyDelta(state);
  return marketGoods(state).flatMap((good) => {
    const have = stockOf(state, good);
    const winter = Math.min(winterNeed(state, good), storageCap(state)); // no use asking for what cannot be stored
    const loss = -(delta[good] ?? 0);
    // In winter the need for its remaining days is the whole story for food and wood.
    const sized = winter > 0 && calendarOf(state.day).season === 'winter';
    const days = !sized && loss > 0.05 ? Math.floor(have / loss) : null;
    const house = BUILDING_SPECS.house.cost[good as Resource] ?? 0;
    let why: string | null = null;
    if (have < winter) why = `winter needs about ${winter}`;
    else if (days !== null && have <= 0) why = 'none left';
    else if (days !== null && days <= balance.daysPerSeason) why = `runs out in ${Math.max(1, days)} ${days <= 1 ? 'day' : 'days'}`;
    // Food and wood are what the village lives on, told of above; a house's other materials are only held, not used up.
    else if (good !== 'food' && good !== 'wood' && have < house) why = `a house needs ${house}`;
    return why ? [{ good, have, why }] : [];
  });
}
