/**
 * A scripted village that lives by its crafts, for the tests of the two broad styles (`playStyles.*.test.ts`): a few
 * specialists or a mix of trades, with the same farmers and woodcutter behind them. The map is open, everything is
 * learned and the workshops are given, so only the economy is measured. No region bonus applies.
 */
import balance from '../balance.json';
import { addBuilding } from '../building';
import { applyCommand } from '../commands';
import { marketGoods, tradeLeft, tradeValue, neighbourToday, type Good } from '../market';
import { BUILDING_SPECS, type BuildingKind } from '../map';
import { foundNeighbours } from '../neighbourSites';
import type { GameState, WorkJob } from '../state';
import { advanceDay } from '../tick';
import { unlockAll } from '../unlocks';
import { winterWoodNeed } from '../winter';
import { isProduct, recipes, stockOf } from '../workshops';
import { knownNeighbours } from './knownNeighbours';
import { createOpenFullVillage } from './openMap';

export type Crew = [WorkJob, number][];

export const CREWS = {
  embroidery: [['shepherd', 2], ['woolSpinner', 2], ['embroiderer', 2]],
  palinka: [['fruitGrower', 4], ['distiller', 2]],
  trades: [['saltBoiler', 1], ['pondKeeper', 1], ['carver', 1], ['vintner', 1], ['milker', 1], ['cheesemaker', 1]],
  fruitAndTrades: [['carver', 1], ['fruitGrower', 2], ['distiller', 1], ['pondKeeper', 1], ['saltBoiler', 1]],
} satisfies Record<string, Crew>;

const YEAR = 4 * balance.daysPerSeason;
const LOT = 5;
/** Only grown villagers are counted on: children may work from `minWorkingAge`, but slowly, and would blur the measure. */
const ADULT = 15;

/** Puts up enough finished workshops for the crew in a row, with two fields and a storehouse. */
function build(s: GameState, crew: Crew): void {
  const kinds: BuildingKind[] = [];
  for (const [job, people] of crew) {
    const kind = (Object.keys(BUILDING_SPECS) as BuildingKind[]).find((k) => BUILDING_SPECS[k].jobs?.[job])!;
    const places = BUILDING_SPECS[kind].jobs![job]!;
    for (let n = 0; n < Math.ceil(people / places); n++) kinds.push(kind);
    const needs = recipes()[job]?.requires;
    if (needs) kinds.push(needs);
  }
  const put = (kind: BuildingKind, x: number, y: number) => void (addBuilding(s, kind, { x, y, rot: 0 }, { done: true }).built = { day: 0 });
  kinds.forEach((kind, i) => put(kind, 44 + 4 * i, 40));
  put('field', 40, 50);
  put('field', 44, 50);
  put('storehouse', 60, 50);
}

/** Fills the jobs with adults in order, whoever already has one keeping it; the rest are idle. Returns the places left empty. */
function staff(s: GameState, wanted: Crew): number {
  const left = new Map(wanted);
  const adults = s.villagers.filter((v) => v.age >= ADULT);
  const free = adults.filter((v) => {
    const n = left.get(v.job as WorkJob) ?? 0;
    if (n > 0) left.set(v.job as WorkJob, n - 1);
    return n === 0;
  });
  for (const v of free) v.job = 'idle';
  for (const [job, n] of left) for (let i = 0; i < n && free.length; i++) free.shift()!.job = job;
  return wanted.reduce((short, [job, n]) => short + Math.max(0, n - s.villagers.filter((v) => v.job === job).length), 0);
}

function plantAround(s: GameState, n: number): void {
  const hut = s.buildings.find((b) => b.kind === 'woodcutterHut')!;
  let planted = 0;
  for (let r = 1.6; r <= 9 && planted < n; r += 0.45)
    for (let a = 0; a < 2 * Math.PI && planted < n; a += 0.45 / r) if (!applyCommand(s, { type: 'plantTree', x: hut.x + r * Math.cos(a), y: hut.y + r * Math.sin(a) })) planted++;
}

/** Trades one lot with whoever offers the best price, and returns the coins that changed hands (none when nobody will). */
function tradeLot(s: GameState, good: Good, side: 'buy' | 'sell'): number {
  const offers = foundNeighbours(s)
    .filter((i) => tradeLeft(s, i, good, side) >= LOT)
    .map((i) => ({ i, value: tradeValue(s, neighbourToday(s, i), good, side, LOT) }))
    .sort((a, b) => (side === 'sell' ? b.value - a.value : a.value - b.value));
  const amount = side === 'sell' ? -LOT : LOT;
  return offers.length && !applyCommand(s, { type: 'trade', neighbour: offers[0].i, resource: good, amount }) ? offers[0].value : 0;
}

/** Sells what the crafts made, then buys food and firewood; returns coins earned less coins spent. */
function market(s: GameState): number {
  let coins = 0;
  const lots = (good: Good, side: 'buy' | 'sell', wanted: () => boolean) => {
    while (wanted()) {
      const value = tradeLot(s, good, side);
      if (value <= 0) return;
      coins += side === 'sell' ? value : -value;
    }
  };
  for (const good of marketGoods(s).filter((g) => isProduct(g) || g === 'cloth')) lots(good, 'sell', () => stockOf(s, good) >= LOT);
  const need: [Good, number][] = [['food', 250], ['wood', winterWoodNeed(s) + 150]];
  for (const [good, upTo] of need) lots(good, 'buy', () => stockOf(s, good) < upTo);
  return coins;
}

export interface Played {
  /** Coins from sales less those spent on food and wood. */
  coins: number;
  hungryDays: number;
  coldDays: number;
  left: number;
  /** Places in the crew, or among its farmers and woodcutter, that nobody filled, over all staffings after the first year. */
  unstaffed: number;
}

export function playStyle(seed: number, crew: Crew): Played {
  const s = knownNeighbours(createOpenFullVillage(seed));
  unlockAll(s);
  s.folkRegion = undefined;
  s.location = '';
  s.settings.cozy = false; // families may leave
  build(s, crew);
  const played = { coins: 0, hungryDays: 0, coldDays: 0, left: 0, unstaffed: 0 };
  for (let d = 0; d < 3 * YEAR; d++) {
    // Nobody here welcomes newcomers: the crew is kept from growing old.
    for (const v of s.villagers) if (v.age > 50) v.age = 30;
    if (d % 5 === 0) {
      const short = staff(s, [...crew, ['woodcutter', 1], ['farmer', 7]]);
      if (d >= YEAR) played.unstaffed += short; // the first year's village is still too young to fill every place
    }
    if (d % 15 === 0) plantAround(s, 8);
    if (s.market?.open && s.market.day === s.day) played.coins += market(s);
    advanceDay(s);
    s.summary = s.settlers = s.events.pending = s.festival.result = s.festival.offer = undefined;
    s.decisions = [];
    if (s.families.some((f) => f.hungry)) played.hungryDays++;
    if (s.families.some((f) => f.cold)) played.coldDays++;
  }
  played.left = s.families.filter((f) => f.leftOnDay !== undefined).length;
  return played;
}
