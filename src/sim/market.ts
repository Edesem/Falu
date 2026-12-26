import balance from './balance.json';
import { storageCap } from './building';
import { cultureMix, isMixedVillage } from './cultures';
import { neighbourStyle } from './regionalStyles';
import { createRng, nextRandom } from './rng';
import { fortuneOf, type Fortune } from './fortune';
import { befriend, friendshipOf } from './friendship';
import { tradeLimits } from './neighbours';
import { foundNeighbours } from './neighbourSites';
import type { GameState, Neighbour } from './state';
import { fameSellFactor, recordSale } from './fame';
import { blendBought } from './craft';
import { cellarBoughtWine, goodEnoughForFame, qualitySellFactor } from './vintage';
import { addStock, stockOf, visibleProducts, isProduct } from './workshops';

const M = balance.market;
/** A basic resource, or a product with a price in `balance.market.prices`. */
export type Good = string;
export const GOODS: Good[] = ['food', 'wood', 'reed', 'clay', 'stone', 'cloth'];
const PRICES = M.prices as Record<string, { buy: number; sell: number }>;

/** What the market trades for this village: the basic goods, and the priced products it has learned. */
export function marketGoods(state: GameState): Good[] {
  return [...GOODS, ...visibleProducts(state).filter((p) => Object.hasOwn(PRICES, p))];
}

export interface NeighbourToday extends Neighbour {
  /** Saxon market towns trade fairly with everyone. */
  fair: boolean;
  surplus: string;
  wants: string;
  /** Their friendship when the market opened: today's dealings tell from the next one. */
  atOpen?: number;
  /** How their harvest went (see `fortune.ts`). */
  fortune?: Fortune;
  /** What you have already sold them today; each unit lowers what they pay for the next. */
  sold?: Partial<Record<Good, number>>;
}

export interface MarketState {
  open: boolean;
  day: number;
  /** Units bought per good and still in the stores: they earn no fame when sold on, and fetch no more than is asked for them. */
  bought?: Partial<Record<Good, number>>;
  /** A Roma musician has already been hired out at this market (`band.ts`). */
  bandOut?: boolean;
  /** A craft the rival has hired before us (`rivals.ts`). */
  taken?: { trade: string; neighbour: number };
  /** The regional fair, held in our village (`marketRights.ts`). */
  fair?: boolean;
  /** A deal has already been carried from this market (`broker.ts`). */
  brokered?: boolean;
  neighbours: { surplus: string; wants: string; friendship?: number; fortune?: Fortune; traded: Partial<Record<Good, number>>; sold?: Partial<Record<Good, number>> }[];
}

/** Friendship as it was at the market's opening, from 0 to 1. */
const warmth = (n: NeighbourToday) => (n.atOpen ?? friendshipOf(n)) / 100;

function cultureBonus(state: GameState, n: NeighbourToday): number {
  if (state.identity === n.culture) return M.cultureMatch;
  if (state.identity) {
    const penalised = !n.fair && state.identity !== 'roma';
    // Friendship closes the gap.
    return penalised ? -M.cultureMatch * (1 - warmth(n)) : 0;
  }
  // Mixed village: partial bonus with neighbours whose culture is well represented.
  const share = cultureMix(state)[n.culture];
  return M.cultureMatch * 0.5 * Math.min(1, share / balance.cultures.identityShare);
}

/**
 * The bonuses on what a neighbour pays: for a friend, for a neighbour of your own style, and for a mixed village with all.
 * They never cheapen a buy, so they add no way to buy goods and sell them straight back for coins.
 */
function villageSellBonus(state: GameState, n: NeighbourToday): number {
  const V = balance.cultures.village;
  // A friend pays a little more, and so does one joined to us by a road or bridge.
  const hosting = state.market?.fair && state.market.day === state.day ? balance.regional.rights.host.sellBonus : 0;
  const friend = balance.regional.friendship.sellBonus * warmth(n) + (n.road ? balance.regional.joint.sellBonus : 0) + hosting;
  if (isMixedVillage(state)) return friend + V.mixedTradeBonus;
  const sameStyle = state.identity === 'hungarian' && n.culture === 'hungarian' && state.identityStyle !== undefined && neighbourStyle(state, n) === state.identityStyle;
  return friend + (sameStyle ? V.styleTradeBonus : 0);
}

function festivalBonus(state: GameState): number {
  const last = state.festival.last;
  if (!last || last.score < balance.festival.oneFamily) return 0;
  return state.day - last.day < balance.daysPerSeason ? M.festivalBonus : 0;
}

/** Whether trade is poor this season: drawn from the village's seed and the season, never before `fromSeason`. */
export function poorSeason(state: GameState): boolean {
  const season = Math.floor(state.day / balance.daysPerSeason);
  if (season < M.poorSeason.fromSeason) return false;
  return createRng(((state.map.seed ?? 0) ^ Math.imul(season + 1, 0x27d4eb2f)) >>> 0)() < M.poorSeason.chance;
}

/**
 * The fraction off what neighbours pay in a poor season, 0 in any other. A Roma village is hit hardest: the extra drop is
 * full with the Roma identity, and otherwise grows with their share of the villagers, up to the identity share.
 */
export function poorSeasonDrop(state: GameState): number {
  if (!poorSeason(state)) return 0;
  const roma = state.identity === 'roma' ? 1 : Math.min(1, cultureMix(state).roma / balance.cultures.identityShare);
  return M.poorSeason.sellDrop + M.poorSeason.romaExtraDrop * roma;
}

/** Sell-price multiplier for a good held in `stock`: 1 below `glutStart` of the storage cap, falling to `1 - glutDrop` at the cap. */
function glutFactor(state: GameState, stock: number): number {
  const cap = storageCap(state);
  if (cap <= 0 || M.glutStart >= 1) return 1;
  const over = (stock / cap - M.glutStart) / (1 - M.glutStart);
  return 1 - M.glutDrop * Math.min(1, Math.max(0, over));
}

/**
 * How many units of a good can be sold before reaching those bought at market: the village's own go first. No limit
 * when nothing bought is left, so that a price shown for more than is in store is the usual one.
 */
function ownStock(state: GameState, good: Good, stock: number): number {
  const bought = state.market?.bought?.[good] ?? 0;
  return bought ? Math.max(0, stock - bought) : Infinity;
}

function unitPrice(state: GameState, n: NeighbourToday, good: Good, side: 'buy' | 'sell', alreadyTraded: number, stock: number, quality: number): number {
  let price = PRICES[good][side];
  if (n.culture === 'saxon' && good === 'cloth' && side === 'sell') price *= 1 + M.saxonClothBonus;
  const H = balance.regional.fortune;
  if (n.surplus === good) price *= n.fortune === 'good' ? H.goodSurplusFactor : M.surplusFactor;
  if (n.wants === good) price *= n.fortune === 'bad' ? H.badWantsFactor : M.wantsFactor;
  if (side === 'sell' && (M.buyerLikes as Record<string, string>)[n.culture] === good) price *= 1 + M.buyerLikeBonus;
  const better = cultureBonus(state, n) + festivalBonus(state);
  price *= side === 'sell' ? 1 + better : 1 - better;
  if (side === 'sell') {
    price *= 1 + villageSellBonus(state, n);
    price *= fameSellFactor(state, good) * quality;
    price *= 1 - poorSeasonDrop(state);
    price *= Math.max(0, 1 - M.sellDropPerUnit * alreadyTraded);
    price *= glutFactor(state, stock);
  }
  return Math.round(price * 100) / 100;
}

/**
 * What one unit sold fetches, `own` being whether the village made it. Goods bought at market are never paid more than
 * the neighbour asks for them, or the bonuses would make buying and selling back pay.
 */
function sellPriceOf(state: GameState, n: NeighbourToday, good: Good, alreadySold: number, stock: number, quality: number, own: boolean): number {
  const price = unitPrice(state, n, good, 'sell', alreadySold, stock, quality);
  return own ? price : Math.min(price, unitPrice(state, n, good, 'buy', 0, stock, quality));
}

/** Coins per unit when you buy from or sell to this neighbour now (selling gets cheaper as you sell more today and as the stores near full). */
export function marketPrice(state: GameState, n: NeighbourToday, good: Good, side: 'buy' | 'sell'): number {
  const stock = stockOf(state, good);
  const quality = qualitySellFactor(state, good);
  if (side === 'buy') return unitPrice(state, n, good, side, 0, stock, quality);
  return sellPriceOf(state, n, good, n.sold?.[good] ?? 0, stock, quality, ownStock(state, good, stock) >= 1);
}

/**
 * Whole coins paid (buy) or received (sell) for trading `qty` of a good with this neighbour today.
 * Rounded in the neighbour's favour, so splitting a trade into small lots never pays.
 * Each unit sold is priced after the ones before it, so splitting a sale never pays more than one big sale.
 */
export function tradeValue(state: GameState, n: NeighbourToday, good: Good, side: 'buy' | 'sell', qty: number): number {
  // Work in whole hundredths (prices carry two decimals) to avoid float error before rounding.
  const sold = n.sold?.[good] ?? 0;
  const stock = stockOf(state, good);
  const quality = qualitySellFactor(state, good); // the same for every unit, and costly for wine
  const own = ownStock(state, good, stock);
  let hundredths = 0;
  for (let k = 0; k < qty; k++) {
    const price = side === 'buy' ? unitPrice(state, n, good, side, 0, stock - k, quality) : sellPriceOf(state, n, good, sold + k, stock - k, quality, k + 1 <= own);
    hundredths += Math.round(price * 100);
  }
  return side === 'buy' ? Math.ceil(hundredths / 100) : Math.floor(hundredths / 100);
}

/**
 * How much more of a good neighbour `i` will sell you, or buy from you, today. Buying and selling are counted apart, and
 * you may buy `market.buyLimitFactor` times what you may sell.
 */
export function tradeLeft(state: GameState, i: number, good: Good, side: 'buy' | 'sell'): number {
  // Only the villages that have been found share the day's trade.
  const known = foundNeighbours(state);
  const at = known.indexOf(i);
  if (at < 0) return 0;
  const host = state.market?.fair && state.market.day === state.day ? balance.regional.rights.host.limitFactor : 1;
  const factor = side === 'buy' ? M.buyLimitFactor : 1;
  const limits = tradeLimits(known.map((k) => state.neighbours[k])).map((l) => l * host * factor);
  const traded = (k: number) => {
    const at = state.market?.neighbours[k];
    const sold = at?.sold?.[good] ?? 0;
    return side === 'sell' ? sold : (at?.traded[good] ?? 0) - sold;
  };
  // A road or bridge lets more go along it, on top of what the villages share.
  const extra = (k: number) => (state.neighbours[k].road ? balance.regional.joint.extraTrade * factor : 0);
  // Finding another village can shrink a limit already traded up to, and never raises the day's total past what the
  // villages known now trade between them.
  // A road's extra is used first at its own stall, and is nobody else's: only what goes over it counts as shared.
  const dayLeft = limits.reduce((t, l) => t + l, 0) - state.neighbours.reduce((t, _, k) => t + Math.max(0, traded(k) - extra(k)), 0);
  return Math.max(0, Math.min(limits[at] + extra(i) - traded(i), Math.max(0, dayLeft) + Math.max(0, extra(i) - traded(i))));
}

export function neighbourToday(state: GameState, i: number): NeighbourToday {
  const today = state.market?.neighbours[i] ?? { surplus: '', wants: '' };
  const village = state.neighbours[i];
  const atOpen = ('friendship' in today ? today.friendship : undefined) ?? friendshipOf(village);
  return { ...village, fair: village.culture === 'saxon', surplus: today.surplus, wants: today.wants, atOpen, fortune: ('fortune' in today ? today.fortune : undefined) ?? 'plain', sold: 'sold' in today ? today.sold : {} };
}

/** Bought goods that have left the stores are no longer counted as bought: what is made after is the village's own. */
export function forgetUsedPurchases(state: GameState): void {
  const bought = state.market?.bought;
  if (!bought) return;
  for (const [good, n] of Object.entries(bought)) bought[good] = Math.min(n!, stockOf(state, good));
}

export function openMarket(state: GameState): void {
  const goods = marketGoods(state); // what the village can trade, so a neighbour may want its cheese
  state.goals.ambitions.marketSince ??= state.day;
  state.market = {
    open: true,
    day: state.day,
    bought: state.market?.bought, // what was bought before and is still in store stays bought
    neighbours: state.neighbours.map((n, i) => {
      const { specialty } = n;
      const fortune = fortuneOf(state, i);
      // Usually what they are known for; otherwise anything, from the same draw.
      const draw = nextRandom(state);
      // A hard year leaves no food to spare, whatever they are known for.
      const spare = fortune === 'bad' ? goods.filter((g) => g !== 'food') : goods;
      const usual = fortune === 'good' ? balance.regional.fortune.goodSpecialtyChance : balance.neighbours.specialtyChance;
      const chance = spare.includes(specialty) ? usual : 0;
      const others = spare.filter((g) => g !== specialty);
      const surplus = draw < chance ? specialty : others[Math.floor(((draw - chance) / (1 - chance)) * others.length)];
      const rest = goods.filter((g) => g !== surplus && g !== specialty);
      const want = rest[Math.floor(nextRandom(state) * rest.length)]; // drawn even in a hard year, to keep the stream in step
      return { surplus, wants: fortune === 'bad' ? 'food' : want, friendship: friendshipOf(n), fortune, traded: {} };
    }),
  };
}

/** The friendship a day's trade with one neighbour is worth, however it was split. */
function tradePoints(traded: Partial<Record<Good, number>>): number {
  const units = Object.values(traded).reduce((sum: number, n) => sum + (n ?? 0), 0);
  const F = balance.regional.friendship;
  return Math.min(F.tradeMaxPerDay, Math.floor(units / F.tradeUnitsPerPoint));
}

/** amount > 0 buys, amount < 0 sells. */
export function trade(state: GameState, i: number, good: Good, amount: number): string | null {
  if (!state.market?.open || state.market.day !== state.day) return 'The market is not open today';
  if (state.neighbours[i]?.foundOn === undefined) return 'There is no such neighbour';
  if (!Number.isInteger(amount) || amount === 0) return 'Trade a whole amount';
  if (!marketGoods(state).includes(good)) return `${good} cannot be traded`;
  const n = neighbourToday(state, i);
  const traded = state.market.neighbours[i].traded;
  // A market opened before friendship was recorded takes it now, before today's dealings can change it.
  state.market.neighbours[i].friendship ??= friendshipOf(state.neighbours[i]);
  const pointsBefore = tradePoints(traded);
  if (Math.abs(amount) > tradeLeft(state, i, good, amount > 0 ? 'buy' : 'sell')) return `They will trade no more ${good} today`;
  if (amount > 0) {
    const cost = tradeValue(state, n, good, 'buy', amount);
    if (state.resources.coins + 1e-9 < cost) return 'Not enough coins';
    if (stockOf(state, good) + amount > storageCap(state)) return 'Not enough room in the stores';
    state.resources.coins -= cost;
    if (good === 'wine') cellarBoughtWine(state);
    if (isProduct(good)) blendBought(state, good);
    addStock(state, good, amount);
    const bought = (state.market.bought ??= {});
    bought[good] = (bought[good] ?? 0) + amount;
    traded[good] = (traded[good] ?? 0) + amount;
  } else {
    const qty = -amount;
    const stock = stockOf(state, good);
    if (stock + 1e-9 < qty) return `Not enough ${good} to sell`;
    addStock(state, good, -qty);
    state.resources.coins += tradeValue(state, n, good, 'sell', qty);
    traded[good] = (traded[good] ?? 0) + qty;
    const sold = (state.market.neighbours[i].sold ??= {});
    sold[good] = (sold[good] ?? 0) + qty;
    // Only what the village made counts towards fame, not what it bought at this market: its own goes first.
    const own = Math.min(qty, ownStock(state, good, stock));
    if (qty > own && state.market.bought?.[good]) state.market.bought[good] -= qty - own;
    if (goodEnoughForFame(state, good)) recordSale(state, good, own);
  }
  const points = tradePoints(traded) - pointsBefore;
  // Every sale or purchase is a dealing, however small, so a friendship trading each market does not cool.
  befriend(state, i, points, 'trade', points > 0 && pointsBefore === 0 ? 'You traded with us at market.' : undefined);
  state.goals.ambitions.traded = true;
  return null;
}
