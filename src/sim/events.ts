import { endRound } from './orders';
import balance from './balance.json';
import data from './events.json';
import { calendarOf, type Season } from './calendar';
import { generateCandidate } from './festival';
import { addGoal } from './goals';
import type { BuildingKind } from './map';
import { createRng } from './rng';
import { grantRenown } from './renown';
import { canWork } from './jobs';
import { upgradeLevel } from './purchases';
import { addLog, ageGroupOf, type Culture, type EventsState, type GameState, type Resource } from './state';

/** What an option does when chosen. Every kind is gentle: none can make a family leave (cozy mode or not). */
export type EventEffect =
  | { kind: 'resource'; resource: Resource; amount: number }
  | { kind: 'mood'; days: number }
  | { kind: 'renown'; amount: number }
  /** `count` workers leave their jobs for `days` days, then go back. */
  | { kind: 'lend'; count: number; days: number }
  /** Puts the goal with this id (from goals.json) on the strip. */
  | { kind: 'goal'; id: string }
  /** A family asks to settle in a free house. */
  | { kind: 'newcomer' }
  /** A level of better seed (or tools), as the market sells; ignored once at the top level. */
  | { kind: 'upgrade'; id: 'seed' | 'tools' }
  /** With this chance one sheep is lost (a gentle risk; never a person). */
  | { kind: 'riskSheep'; chance: number }
  /** Music points for the next festival's score. */
  | { kind: 'festivalMusic'; points: number }
  | { kind: 'chronicle'; text: string };

export interface EventOption {
  label: string;
  /** Resources used up when this option is chosen; it is refused when they are not in store. */
  cost?: Partial<Record<Resource, number>>;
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
    /** The village has people of these age groups. */
    people?: ('child' | 'elder')[];
    /** At least one of these cultures lives in the village. */
    cultures?: Culture[];
  };
  /** Always two options. */
  options: [EventOption, EventOption];
}

export const EVENTS = data.events as EventDef[];

let catalogue: EventDef[] = EVENTS;

/** Swaps the catalogue; for tests that need events of their own. */
export function setEventCatalogue(defs: EventDef[]): void {
  catalogue = defs;
}

export function resetEventCatalogue(): void {
  catalogue = EVENTS;
}

export function eventById(id: string): EventDef | undefined {
  return catalogue.find((e) => e.id === id);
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
  return { history: [], away: [] };
}

const rngFor = (state: GameState, salt: number) => createRng((state.rngSeed ^ Math.imul(state.day + 1, 0x9e3779b1) ^ salt) >>> 0);

/** Picks this season's event day (or none) once, from the seed. The first season is quiet. */
export function scheduleSeasonEvent(state: GameState): void {
  const season = seasonIndexOf(state.day);
  if (state.events.scheduledSeason === season) return;
  state.events.scheduledSeason = season;
  state.events.nextDay = undefined;
  const rng = createRng((state.rngSeed ^ Math.imul(season + 1, 0x85ebca6b)) >>> 0);
  const chance = rng();
  const offset = Math.floor(rng() * SEASON_DAYS);
  const day = season * SEASON_DAYS + offset;
  if (chance >= balance.events.chancePerSeason || day < balance.events.firstDay) return;
  state.events.nextDay = day;
}

function busyToday(state: GameState): boolean {
  return state.market?.day === state.day || state.festival.history?.at(-1)?.day === state.day;
}

/** Opens the event with this id as the pending card, whatever the day (dev tool and the roll). Returns why not, or null. */
export function triggerEvent(state: GameState, id: string): string | null {
  const def = eventById(id);
  if (!def) return `No event ${id}`;
  if (state.events.pending) return 'An event is already open';
  state.events.pending = { id, day: state.day };
  addLog(state, `${def.title}: ${def.text}`, true);
  return null;
}

/** Runs once a day: rolls the season's event when its day comes, never on a festival or market day. */
export function rollEvent(state: GameState): void {
  scheduleSeasonEvent(state);
  const { nextDay, pending } = state.events;
  if (nextDay === undefined || pending || state.day < nextDay) return;
  if (busyToday(state)) return; // waits for the next quiet day
  state.events.nextDay = undefined;
  const pool = eligibleEvents(state);
  if (pool.length === 0) return;
  let roll = rngFor(state, 0x2545f491)() * pool.reduce((sum, e) => sum + e.weight, 0);
  const pick = pool.find((e) => (roll -= e.weight) < 0) ?? pool[pool.length - 1];
  triggerEvent(state, pick.id);
}

function lend(state: GameState, count: number, days: number): number {
  const lentIds = new Set(state.events.away.map((a) => a.villagerId));
  const free = state.villagers.filter((v) => !v.task && canWork(v) && ageGroupOf(v) === 'adult' && !lentIds.has(v.id));
  free.sort((a, b) => Number(a.job === 'idle') - Number(b.job === 'idle') || a.id - b.id);
  const chosen = free.slice(0, count);
  for (const v of chosen) {
    state.events.away.push({ villagerId: v.id, job: v.job, until: state.day + days });
    endRound(state, v);
    v.job = 'idle';
  }
  return chosen.length;
}

/** Brings lent workers back to their jobs when their days are over. */
export function returnLent(state: GameState): void {
  const back = state.events.away.filter((a) => state.day >= a.until);
  if (back.length === 0) return;
  state.events.away = state.events.away.filter((a) => !back.includes(a));
  for (const a of back) {
    const v = state.villagers.find((x) => x.id === a.villagerId);
    if (v && v.job === 'idle' && !v.task) v.job = a.job;
  }
}

/** Whether this villager is away on an event errand and so cannot be given a job. */
export function isLent(state: GameState, villagerId: number): boolean {
  return state.events.away.some((a) => a.villagerId === villagerId);
}

function applyEffect(state: GameState, e: EventEffect): void {
  switch (e.kind) {
    case 'resource':
      state.resources[e.resource] = Math.max(0, state.resources[e.resource] + e.amount);
      return;
    case 'mood':
      state.festival.joyUntilDay = Math.max(state.festival.joyUntilDay ?? 0, state.day + e.days);
      return;
    case 'renown':
      grantRenown(state, e.amount, 'a neighbourly deed');
      return;
    case 'lend':
      lend(state, e.count, e.days);
      return;
    case 'goal':
      addGoal(state, e.id);
      return;
    case 'newcomer':
      if (!state.settlers && state.buildings.some((b) => b.kind === 'house' && b.done && b.familyId === undefined)) {
        state.settlers = generateCandidate(state);
        addLog(state, `The ${state.settlers.surname} family asks to settle in the empty house.`, true);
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
        addLog(state, 'A sheep was lost to the wolves.', true);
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
      addLog(state, e.text, true);
      return;
  }
}

/** The `answerEvent` command: pays the option's cost, applies its effects and files the event in the history. */
export function answerEvent(state: GameState, option: number): string | null {
  const pending = state.events.pending;
  const def = pending && eventById(pending.id);
  if (!pending || !def) return 'Nothing to decide';
  const opt = def.options[option];
  if (!opt) return 'No such choice';
  const cost = Object.entries(opt.cost ?? {}) as [Resource, number][];
  for (const [r, n] of cost) if (state.resources[r] < n) return `Not enough ${r}`;
  for (const [r, n] of cost) state.resources[r] -= n;
  state.events.pending = undefined;
  state.events.history.push({ id: def.id, day: state.day, option });
  addLog(state, `${def.title}: ${opt.label}.`, true);
  for (const e of opt.effects) applyEffect(state, e);
  return null;
}

