/**
 * Going between (design doc, Trade and neighbours: a mixed village "can broker deals between villages that don't trade
 * well with each other"): on a market day one of ours carries a deal from one neighbour to another, and is paid for it.
 * The numbers are `regional.broker` in balance.json.
 */
import balance from './balance.json';
import { isMixedVillage } from './cultures';
import { lendable, lendVillager } from './events';
import { befriend, friendshipOf } from './friendship';
import { foundNeighbours } from './neighbourSites';
import { regionalOf } from './regional';
import { textHash } from './regionalStyles';
import { addLog, type GameState } from './state';

const B = balance.regional.broker;

export interface BrokerOffer {
  a: number;
  b: number;
  coins: number;
}

/** Today's deal to carry, if there is one: the same all day. */
export function brokerOffer(state: GameState): BrokerOffer | undefined {
  const { market } = state;
  if (!market?.open || market.day !== state.day || !isMixedVillage(state)) return undefined;
  // Goodwill as it stood when the stalls opened, so a day's trade does not change what is on offer.
  const goodwill = (i: number) => market.neighbours[i]?.friendship ?? friendshipOf(state.neighbours[i]);
  const willing = foundNeighbours(state).filter((i) => state.neighbours[i].culture !== 'saxon' && goodwill(i) >= B.from);
  const order = (a: number, b: number) => (textHash(`${state.day}:${state.neighbours[a].name}:${state.neighbours[b].name}`) ^ (state.map.seed ?? 0)) >>> 0;
  const pairs = willing
    .flatMap((a) => willing.filter((b) => b > a && state.neighbours[a].culture !== state.neighbours[b].culture).map((b) => [a, b]))
    .sort(([a, b], [c, d]) => order(a, b) - order(c, d));
  if (!pairs.length) return undefined;
  const [a, b] = pairs[0];
  return { a, b, coins: Math.min(goodwill(a), goodwill(b)) >= B.friendFrom ? B.friendCoins : B.coins };
}

export function brokerProblem(state: GameState): string | null {
  if (!brokerOffer(state)) return 'Nobody needs a go-between today';
  if (state.market!.brokered) return 'One deal a market day';
  if (state.regional?.deal) return 'Our go-between is still away';
  if (!lendable(state, 1).length) return 'Nobody is free to go';
  return null;
}

export function brokerDeal(state: GameState): string | null {
  const problem = brokerProblem(state);
  if (problem) return problem;
  const { a, b, coins } = brokerOffer(state)!;
  const [who] = lendable(state, 1);
  lendVillager(state, who, B.days, true);
  regionalOf(state).deal = { a, b, coins, until: state.day + B.days, villager: who.id };
  state.market!.brokered = true;
  state.goals.ambitions.traded = true;
  addLog(state, 'people', `A go-between sets off with a deal from ${state.neighbours[a].name} to ${state.neighbours[b].name}.`);
  return null;
}

/** The fee, once the go-between is home. */
export function settleDeal(state: GameState): void {
  const deal = state.regional?.deal;
  if (!deal || state.day < deal.until) return;
  delete state.regional!.deal;
  if (!state.villagers.some((v) => v.id === deal.villager)) return;
  state.resources.coins += deal.coins;
  for (const i of [deal.a, deal.b]) befriend(state, i, B.friendship, 'deal', 'You carried a deal for us.');
  state.regional!.brokered = (state.regional!.brokered ?? 0) + 1;
  const text = `Our go-between is home: ${state.neighbours[deal.a].name} and ${state.neighbours[deal.b].name} are agreed, and we have ${deal.coins} coins for it.`;
  state.news.push(text);
  addLog(state, 'event', text, { chronicle: true });
}
