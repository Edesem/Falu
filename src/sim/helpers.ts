/**
 * Helping each other (design doc, Neighbouring villages): a known neighbour asks for hands with a big build, the village
 * lends a few grown-ups, and a friend sends food when a family goes hungry. There is no penalty for saying nothing. The
 * numbers are `regional.help` in balance.json.
 */
import balance from './balance.json';
import { storageCap } from './building';
import { calendarOf } from './calendar';
import { lendable, lendVillager, returnLent } from './events';
import { befriend, friendshipOf } from './friendship';
import { foundNeighbours } from './neighbourSites';
import { regionalOf } from './regional';
import { textHash } from './regionalStyles';
import { grantRenown } from './renown';
import { createRng } from './rng';
import { activeFamilies, addLog, type GameState } from './state';
import { rememberHelp } from './welcoming';

const H = balance.regional.help;
const BUILDS = ['barn', 'church', 'mill', 'bridge'] as const;
export type BigBuild = (typeof BUILDS)[number];

/** At the start of spring, summer and autumn, a neighbour may ask for hands until the season ends. */
export function offerHelpAsk(state: GameState): void {
  if (state.day % balance.daysPerSeason !== 0 || calendarOf(state.day).season === 'winter' || state.regional?.ask) return;
  const known = foundNeighbours(state);
  // A stream of its own, so the village's draws are not shifted.
  const rng = createRng((textHash(`help:${state.day}`) ^ (state.map.seed ?? 0)) >>> 0);
  if (!known.length || rng() >= H.askChance) return;
  const neighbour = known[Math.floor(rng() * known.length)];
  const what = BUILDS[Math.floor(rng() * BUILDS.length)];
  regionalOf(state).ask = { neighbour, what, until: state.day + balance.daysPerSeason };
  const text = `${state.neighbours[neighbour].name} is building a ${what} and asks for hands.`;
  state.news.push(text);
  addLog(state, 'event', text);
}

/** Forgets an ask whose season is over. */
export function lapseHelpAsk(state: GameState): void {
  const ask = state.regional?.ask;
  if (ask && state.day >= ask.until) delete state.regional!.ask;
}

/** Why `count` helpers cannot go now, or null. */
export function helpProblem(state: GameState, count: number): string | null {
  if (state.regional?.help) return 'Our helpers are still away';
  if (!state.regional?.ask) return 'Nobody is asking for hands';
  if (!Number.isInteger(count) || count < 1 || count > H.maxHelpers) return `Send 1 to ${H.maxHelpers}`;
  if (lendable(state, count).length < count) return 'Not enough grown-ups are free to go';
  return null;
}

export function sendHelpers(state: GameState, count: number): string | null {
  const problem = helpProblem(state, count);
  if (problem) return problem;
  const regional = regionalOf(state);
  const { neighbour, what } = regional.ask!;
  const sent = lendable(state, count);
  for (const v of sent) lendVillager(state, v, H.days, true);
  regional.help = { neighbour, what, until: state.day + H.days, count, days: H.days, villagers: sent.map((v) => v.id) };
  delete regional.ask;
  addLog(state, 'people', `${count === 1 ? 'A helper sets' : `${count} helpers set`} off to ${state.neighbours[neighbour].name} to raise their ${what}.`);
  return null;
}

/** Brings the helpers home at once. The promise is broken, and felt. */
export function recallHelpers(state: GameState): string | null {
  const help = state.regional?.help;
  if (!help) return 'Nobody is away helping';
  for (const a of state.events.away) if (help.villagers.includes(a.villagerId)) a.until = state.day;
  returnLent(state);
  befriend(state, help.neighbour, -H.recallPenalty, 'broken', `You called your helpers home before the ${help.what} was done.`);
  delete state.regional!.help;
  addLog(state, 'people', `Our helpers come home early from ${state.neighbours[help.neighbour].name}.`);
  return null;
}

/** The reward, once the helpers' days are done. */
export function settleHelpers(state: GameState): void {
  const help = state.regional?.help;
  if (!help || state.day < help.until) return;
  delete state.regional!.help;
  // Only those still of the village count: some may have died, or their family moved away.
  const home = help.villagers.filter((id) => state.villagers.some((v) => v.id === id)).length;
  if (!home) return;
  const { name } = state.neighbours[help.neighbour];
  befriend(state, help.neighbour, H.perHelperDay * home * help.days, 'help', `You helped raise our ${help.what}.`);
  rememberHelp(state, help.neighbour);
  grantRenown(state, H.renown, 'a neighbourly deed');
  const text = `Our helpers are home: the ${help.what} at ${name} stands, and they will remember it.`;
  state.news.push(text);
  addLog(state, 'event', text, { chronicle: true });
}

/** A friend sends food when a family of the village goes hungry, once a year from each. */
export function friendsGift(state: GameState): void {
  if (!activeFamilies(state).some((f) => f.hungry)) return;
  const room = Math.min(H.giftFood, storageCap(state) - state.resources.food);
  if (room <= 0) return;
  const friend = foundNeighbours(state)
    .map((i) => state.neighbours[i])
    .filter((n) => friendshipOf(n) >= H.giftFrom && state.day - (n.lastGiftOn ?? -H.giftEveryDays) >= H.giftEveryDays)
    .sort((a, b) => friendshipOf(b) - friendshipOf(a))[0];
  if (!friend) return;
  friend.lastGiftOn = state.day;
  state.resources.food += room;
  const text = `${friend.name} heard we are going hungry and sent food.`;
  state.news.push(text);
  addLog(state, 'event', text, { chronicle: true });
}
