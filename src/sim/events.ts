export { isGone } from './away';
import { courtNewcomers } from './rivals';
import { endRound, endTask, orderVillager, homeDoor } from './orders';
import balance from './balance.json';
import data from './events.json';
import { calendarOf, type Season } from './calendar';
import { generateCandidate, hasNewcomerName } from './festival';
import { helpNeighbour } from './welcoming';
import { addGoal } from './goals';
import type { BuildingKind } from './map';
import { createRng } from './rng';
import { grantRenown } from './renown';
import { canWork, giveJob, hasRoomFor, joinFamilyTrade } from './jobs';
import { fullName } from './names';
import { upgradeLevel } from './upgrades';
import { reveal } from './fog';
import { placeDef } from './placeCards';
import { bringHome, giveRumours, settlePlace, teach, unheardPlace } from './places';
import { addLog, ageGroupOf, type Culture, type EventsState, type GameState, type Place, type Resource, type Villager, type WorkJob } from './state';

/** What an option does when chosen. Every kind is gentle: none can make a family leave (cozy mode or not). */
export type EventEffect =
  | { kind: 'resource'; resource: Resource; amount: number }
  | { kind: 'mood'; days: number }
  | { kind: 'renown'; amount: number }
  /** `count` workers leave their jobs for `days` days, then go back. */
  /** `gone`: the errand leaves the village. */
  | { kind: 'lend'; count: number; days: number; gone?: boolean }
  /** Puts the goal with this id (from goals.json) on the strip. */
  | { kind: 'goal'; id: string }
  /** A family asks to settle in a free house. */
  | { kind: 'newcomer' }
  /** The village lends a hand to a neighbour it knows, whose people hear well of it. */
  /** `toBadHarvest`: the help goes to a neighbour whose harvest failed, when the village knows one. */
  | { kind: 'helpNeighbour'; toBadHarvest?: boolean }
  /** A level of better seed (or tools), as the market sells; ignored once at the top level. */
  | { kind: 'upgrade'; id: 'seed' | 'tools' }
  /** With this chance one sheep is lost (a gentle risk; never a person). */
  | { kind: 'riskSheep'; chance: number }
  /** Music points for the next festival's score. */
  | { kind: 'festivalMusic'; points: number }
  /** Opens the land round the hidden place the card is about. */
  | { kind: 'reveal'; radius: number }
  /** The villager who went there gets better at a trade. */
  | { kind: 'skill'; job: WorkJob; amount: number }
  /** Sheep or berry bushes set down near the village. */
  | { kind: 'sheep'; count: number }
  | { kind: 'bushes'; count: number }
  /** The village hears of more hidden places. */
  | { kind: 'rumours'; count: number }
  /** Goes well with this chance, otherwise not; either way the player is told. */
  | { kind: 'chance'; chance: number; win: Outcome; lose: Outcome }
  | { kind: 'chronicle'; text: string };

interface Outcome {
  text: string;
  effects: EventEffect[];
}

export interface EventOption {
  label: string;
  /** Resources used up when this option is chosen; it is refused when they are not in store. */
  cost?: Partial<Record<Resource, number>>;
  /** Something the village must have for this option. */
  needs?: 'emptyHouse' | 'unheardPlace';
  /** Told to the player once this option is chosen. */
  result?: string;
  effects: EventEffect[];
}

export interface EventDef {
  id: string;
  title: string;
  text: string;
  seasons: Season[];
  weight: number;
  /** Days before the same event may come again. */
  cooldownDays?: number;
  conditions?: {
    minTier?: number;
    /** Finished buildings the village must have. */
    buildings?: BuildingKind[];
    minResources?: Partial<Record<Resource, number>>;
    /** The next festival of the calendar has not come yet. */
    festivalAhead?: boolean;
    /** This purchased upgrade is not yet at its top level. */
    upgradeOpen?: 'seed' | 'tools';
    /** There is a hidden place the village has not heard of. */
    unheardPlace?: boolean;
    /** The village has people of these age groups. */
    people?: ('child' | 'elder')[];
    /** At least one of these cultures lives in the village. */
    cultures?: Culture[];
  };
  /** Always two options. */
  options: [EventOption, EventOption];
}

/** What a card shows, whatever opened it. */
export type EventCardDef = Pick<EventDef, 'id' | 'title' | 'text' | 'options'>;

export const EVENTS = data.events as EventDef[];

let catalogue: EventDef[] = EVENTS;

/** Swaps the catalogue; for tests that need events of their own. */
export function setEventCatalogue(defs: EventDef[]): void {
  catalogue = defs;
}

export function resetEventCatalogue(): void {
  catalogue = EVENTS;
}

/** The card with this id: a seasonal event's, or a hidden place's. */
export function eventById(id: string): EventCardDef | undefined {
  return catalogue.find((e) => e.id === id) ?? placeDef(id);
}

const SEASON_DAYS = balance.daysPerSeason;
const seasonIndexOf = (day: number) => Math.floor(day / SEASON_DAYS);

function conditionsMet(state: GameState, def: EventDef): boolean {
  const c = def.conditions;
  if (!c) return true;
  if (c.minTier !== undefined && state.progression.tier < c.minTier) return false;
  if (c.buildings?.some((k) => !state.buildings.some((b) => b.kind === k && b.done))) return false;
  if (c.minResources && Object.entries(c.minResources).some(([r, n]) => state.resources[r as Resource] < (n ?? 0))) return false;
  if (c.festivalAhead && !(state.festival.next && state.festival.next.day >= state.day)) return false;
  if (c.upgradeOpen && upgradeLevel(state, c.upgradeOpen) >= balance.purchases[c.upgradeOpen].max) return false;
  if (c.unheardPlace && !unheardPlace(state)) return false;
  if (c.people?.some((g) => !state.villagers.some((v) => ageGroupOf(v) === g))) return false;
  if (c.cultures && !state.families.some((f) => f.leftOnDay === undefined && c.cultures!.includes(f.culture))) return false;
  return true;
}

/** The events that could happen today: right season, conditions met, not repeated too soon. */
export function eligibleEvents(state: GameState): EventDef[] {
  const season = calendarOf(state.day).season;
  return catalogue.filter((def) => {
    if (!def.seasons.includes(season)) return false;
    if (!conditionsMet(state, def)) return false;
    const last = [...state.events.history].reverse().find((h) => h.id === def.id);
    return !(last && def.cooldownDays !== undefined && state.day < last.day + def.cooldownDays);
  });
}

export function newEvents(): EventsState {
  return { history: [], days: [], away: [] };
}

const rngFor = (state: GameState, salt: number) => createRng((state.rngSeed ^ Math.imul(state.day + 1, 0x9e3779b1) ^ salt) >>> 0);

/**
 * Draws this season's event days once, from the seed: a day in each of `events.windows` (days of the season, set between the market
 * days so that the waits are short), the last window only now and then. None in the game's first days, or on a day already over
 * (a save from before the draw).
 */
export function scheduleSeasonEvents(state: GameState): void {
  const season = seasonIndexOf(state.day);
  if (state.events.scheduledSeason === season) return;
  state.events.scheduledSeason = season;
  const rng = createRng((state.rngSeed ^ Math.imul(season + 1, 0x85ebca6b)) >>> 0);
  state.events.days = balance.events.windows.flatMap(({ from, to, chance }) => {
    const [comes, at] = [rng() < chance, rng()];
    const first = Math.max(season * SEASON_DAYS + from - 1, balance.events.firstDay);
    const day = first + Math.floor(at * (season * SEASON_DAYS + to - first));
    return comes && day >= state.day ? [day] : [];
  });
}

export function busyToday(state: GameState): boolean {
  return state.market?.day === state.day || state.festival.history?.at(-1)?.day === state.day || state.regional?.fair?.day === state.day || Boolean(state.regional?.card);
}

/** Opens the event with this id as the pending card, whatever the day (dev tool and the roll). Returns why not, or null. */
export function triggerEvent(state: GameState, id: string): string | null {
  const def = eventById(id);
  if (!def) return `No event ${id}`;
  if (state.events.pending) return 'An event is already open';
  state.events.pending = { id, day: state.day };
  addLog(state, 'event', `${def.title}: ${def.text}`, { chronicle: true, topic: def.title });
  return null;
}

/** Dev tool: takes an open card away unanswered, with a chronicle line so that it does not just vanish. */
export function dropPendingEvent(state: GameState): void {
  const def = state.events.pending && eventById(state.events.pending.id);
  state.events.pending = undefined;
  if (def) addLog(state, 'event', `${def.title}: left unanswered.`, { chronicle: true, topic: def.title });
}

/** Runs once a day: rolls an event when one of the season's days comes, never on a festival or market day nor soon after the last card. */
export function rollEvent(state: GameState): void {
  scheduleSeasonEvents(state);
  const { days, pending, history } = state.events;
  if (days.length === 0 || pending || state.day < days[0]) return;
  const last = history.at(-1)?.day;
  if (busyToday(state) || (last !== undefined && state.day - last < balance.events.minGapDays)) return; // waits for the next quiet day
  days.shift();
  const pool = eligibleEvents(state);
  if (pool.length === 0) return;
  let roll = rngFor(state, 0x2545f491)() * pool.reduce((sum, e) => sum + e.weight, 0);
  const pick = pool.find((e) => (roll -= e.weight) < 0) ?? pool[pool.length - 1];
  triggerEvent(state, pick.id);
}

/** Who would go if `count` workers were lent out now: those with a job first, then the idle, and last those working to an order given by hand. */
export function lendable(state: GameState, count: number): Villager[] {
  const rank = (v: Villager) => (v.task ? 2 : Number(v.job === 'idle'));
  return state.villagers
    .filter((v) => v.task?.type !== 'go' && canWork(v) && ageGroupOf(v) === 'adult' && !isLent(state, v.id))
    .sort((a, b) => rank(a) - rank(b) || a.id - b.id)
    .slice(0, count);
}

/**
 * Sends this villager off for `days` days; `returnLent` gives them back their job and order. `gone` for an errand that
 * leaves the village: nobody sees them until they are back, and they pitch no tent here.
 */
export function lendVillager(state: GameState, v: Villager, days: number, gone = false): void {
  const t = v.task;
  const order = t?.type === 'gather' ? ({ type: 'node', id: t.nodeId } as const) : t?.type === 'build' ? ({ type: 'building', id: t.buildingId } as const) : undefined;
  endTask(state, v);
  state.events.away.push({ villagerId: v.id, job: v.job, until: state.day + days, order, ...(gone ? { gone } : {}) });
  endRound(state, v);
  giveJob(state, v, 'idle');
  if (gone) {
    v.stay = undefined;
    delete v.tent;
    delete v.camp;
  }
}

function lend(state: GameState, count: number, days: number, gone?: boolean): void {
  for (const v of lendable(state, count)) lendVillager(state, v, days, gone);
}

/**
 * Brings lent workers back to their jobs and orders when their days are over. In the middle of a day (`state.dayClock`
 * past dawn) an order starts from their own door, at this hour.
 */
export function returnLent(state: GameState): void {
  const back = state.events.away.filter((a) => state.day >= a.until);
  if (back.length === 0) return;
  state.events.away = state.events.away.filter((a) => !back.includes(a));
  for (const a of back) {
    const v = state.villagers.find((x) => x.id === a.villagerId);
    if (!v || v.job !== 'idle' || v.task) continue;
    if (a.joinTrade && ageGroupOf(v) === 'adult') {
      joinFamilyTrade(state, v);
      continue;
    }
    if (!hasRoomFor(state, a.job)) {
      addLog(state, 'people', `${fullName(state, v)} is back from the errand, but there is no place left for their work.`);
      continue;
    }
    giveJob(state, v, a.job);
    const midday = state.dayClock > 0;
    if (a.order) orderVillager(state, v.id, { ...a.order, ...(midday ? { dayFraction: state.dayClock } : {}) }, midday && a.gone ? homeDoor(state, v) : undefined); // refused when the tree is felled or the building done: they keep to their job
  }
}

/** Whether this villager is away on an event errand and so cannot be given a job. */
export function isLent(state: GameState, villagerId: number): boolean {
  return state.events.away.some((a) => a.villagerId === villagerId);
}

export const hasEmptyHouse = (state: GameState) => state.buildings.some((b) => b.kind === 'house' && b.done && b.familyId === undefined);

/** What a hidden place's card is about: the place, and who went there. */
interface Visit {
  place?: Place;
  villager?: Villager;
  /** The card's title, which every line about it carries. */
  topic: string;
}

function applyEffect(state: GameState, e: EventEffect, visit: Visit): void {
  switch (e.kind) {
    case 'resource':
      state.resources[e.resource] = Math.max(0, state.resources[e.resource] + e.amount);
      return;
    case 'mood':
      state.festival.joyUntilDay = Math.max(state.festival.joyUntilDay ?? 0, state.day + e.days);
      return;
    case 'renown':
      grantRenown(state, e.amount, visit.place ? 'a find in the land around' : 'a neighbourly deed', visit.topic);
      return;
    case 'lend':
      lend(state, e.count, e.days, e.gone);
      return;
    case 'goal':
      addGoal(state, e.id);
      return;
    case 'helpNeighbour':
      helpNeighbour(state, visit.topic, e.toBadHarvest);
      return;
    case 'newcomer':
      if (!state.settlers && hasEmptyHouse(state) && !quiet(state)) {
        const candidate = generateCandidate(state);
        if (!candidate) return;
        state.settlers = candidate;
        addLog(state, 'people', `The ${candidate.surname} family asks to settle in the empty house.`);
        courtNewcomers(state); // now, not tonight: otherwise they are welcomed before the rival has asked
      }
      return;
    case 'upgrade':
      if (upgradeLevel(state, e.id) < balance.purchases[e.id].max) (state.purchases ??= { seed: 0, tools: 0 })[e.id] += 1;
      return;
    case 'riskSheep': {
      const sheep = state.nodes.filter((n) => n.kind === 'sheep');
      const rng = rngFor(state, 0x51ee9);
      if (sheep.length > 0 && rng() < e.chance) {
        const lost = sheep[Math.floor(rng() * sheep.length)];
        state.nodes = state.nodes.filter((n) => n !== lost);
        addLog(state, 'warning', 'A sheep was lost to the wolves.', { chronicle: true, topic: visit.topic });
      }
      return;
    }
    case 'festivalMusic': {
      const next = state.festival.next;
      if (next) {
        const old = state.festival.musicBonus;
        const same = old && old.id === next.id && old.day === next.day;
        state.festival.musicBonus = { id: next.id, day: next.day, points: (same ? old.points : 0) + e.points };
      }
      return;
    }
    case 'chronicle':
      addLog(state, 'event', e.text, { chronicle: true, topic: visit.topic });
      return;
    case 'reveal':
      if (visit.place) reveal(state, visit.place.x, visit.place.y, e.radius);
      return;
    case 'skill':
      teach(visit.villager, e.job, e.amount);
      return;
    case 'sheep':
      bringHome(state, 'sheep', e.count);
      return;
    case 'bushes':
      bringHome(state, 'bush', e.count);
      return;
    case 'rumours':
      giveRumours(state, e.count);
      return;
    case 'chance': {
      const roll = rngFor(state, 0x6a09e667 ^ (visit.place?.id ?? 0))();
      const outcome = roll < e.chance ? e.win : e.lose;
      tell(state, outcome.text, visit.topic);
      for (const inner of outcome.effects) applyEffect(state, inner, visit);
      return;
    }
  }
}

/** Tells the player how it went, and writes it in the chronicle. */
function tell(state: GameState, text: string, topic: string): void {
  state.news.push(text);
  addLog(state, 'event', text, { chronicle: true, topic });
}

/** After a family is lost to a neighbour, none asks for a while. */
const quiet = (state: GameState) => state.day < (state.regional?.quietUntil ?? 0);

/** Why the village cannot choose this option, or null. */
export function optionProblem(state: GameState, opt: EventOption): string | null {
  const short = (Object.entries(opt.cost ?? {}) as [Resource, number][]).find(([r, n]) => state.resources[r] < n);
  if (short) return `Not enough ${short[0]}`;
  if (opt.effects.some((e) => e.kind === 'lend') && lendable(state, 1).length === 0) return 'Nobody is free to go';
  if (opt.needs === 'emptyHouse' && !hasEmptyHouse(state)) return 'You need an empty house first';
  if (opt.needs === 'emptyHouse' && state.settlers) return 'Another family is already asking for the house';
  if (opt.effects.some((e) => e.kind === 'newcomer') && !hasNewcomerName(state)) return 'There is no family left to come';
  if (opt.effects.some((e) => e.kind === 'newcomer') && quiet(state)) return 'No family will come so soon after one went elsewhere';
  if (opt.needs === 'unheardPlace' && !unheardPlace(state)) return 'There is nothing new to hear of';
  return null;
}

/** The `answerEvent` command: pays the option's cost, applies its effects and files the event in the history. */
export function answerEvent(state: GameState, option: number): string | null {
  const pending = state.events.pending;
  const def = pending && eventById(pending.id);
  if (!pending || !def) return 'Nothing to decide';
  const opt = def.options[option];
  if (!opt) return 'No such choice';
  const problem = optionProblem(state, opt);
  if (problem) return problem;
  const cost = Object.entries(opt.cost ?? {}) as [Resource, number][];
  for (const [r, n] of cost) state.resources[r] -= n;
  state.events.pending = undefined;
  const visit: Visit = { topic: def.title, ...(pending.placeId !== undefined && { place: settlePlace(state, pending.placeId), villager: state.villagers.find((v) => v.id === pending.villagerId) }) };
  if (!visit.place) state.events.history.push({ id: def.id, day: state.day, option });
  addLog(state, 'event', `${def.title}: ${opt.label}.`, { chronicle: true, topic: def.title });
  if (opt.result) tell(state, opt.result, def.title);
  for (const e of opt.effects) applyEffect(state, e, visit);
  return null;
}

