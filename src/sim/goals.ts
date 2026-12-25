import { sownFields } from './fields';
import balance from './balance.json';
import { ambitious, competes } from './competition';
import { beautyOf } from './beauty';
import { bestFameLevel } from './fame';
import data from './goals.json';
import { calendarOf, YEAR_DAYS, type Season } from './calendar';
import { plotBuilt, storageCap } from './building';
import { canHold, festivalById, festivalTiers, upcomingFestivals } from './festival';
import { exploredFraction } from './fog';
import { BUILDING_SPECS, type BuildingKind } from './map';
import { createRng } from './rng';
import { grantRenown } from './renown';
import { isUnlocked } from './unlocks';
import { productDefs, stockOf } from './workshops';
import { activeFamilies, addLog, generationOf, type Goal, type GameState, type Resource } from './state';

/** One entry of `goals.json`. Which of the optional fields apply depends on `kind`. */
export interface GoalTemplate {
  id: string;
  kind: Goal['kind'];
  text: string;
  /** The wording when the target is more than one, where the noun changes. */
  textMany?: string;
  reward: number;
  /** The most the target rises to however often the goal has been completed. */
  max?: number;
  /** Seasons in which the goal may be offered; all of them when absent. */
  seasons?: Season[];
  /** When an unfinished goal lapses: at the end of the season it was offered in, or when winter begins. Never when absent. */
  until?: 'seasonEnd' | 'winter';
  /** A fixed target; stockpile goals use `base` and `perPerson` instead. */
  target?: number;
  resource?: Resource;
  /** For a `product` goal: the product to hold in store; offered once the village has learned it. */
  product?: string;
  base?: number;
  perPerson?: number;
  building?: BuildingKind;
  metric?: 'families' | 'skill' | 'plant' | 'explore';
  job?: string;
  /** A festival goal that is offered only in the last days before the next festival, for that festival. */
  daysBefore?: number;
  /** May be offered again after it was completed. */
  repeatable?: boolean;
}

export const GOAL_TEMPLATES = data.goals as GoalTemplate[];

/** One entry of the `ambitions` list in `goals.json`: a long, optional goal the player may pin. */
export interface AmbitionTemplate {
  id: string;
  metric: 'population' | 'generations' | 'selfSufficient' | 'marketTown' | 'prettiest' | 'famousProduct' | 'brokered' | 'danceWins';
  /** People, generations, or years, by metric. */
  target: number;
  reward: number;
  text: string;
  /** The chronicle line when it is achieved. */
  done: string;
  /** The game system it waits for; it is not offered until that system exists. */
  needs?: string;
}

export const AMBITION_TEMPLATES = data.ambitions as AmbitionTemplate[];

/** Systems the game has. An ambition that needs one not listed here stays hidden. */
const SYSTEMS: ReadonlySet<string> = new Set(['fame', 'prettiestVillage', 'marketTown']);


const SEASON_DAYS = balance.daysPerSeason;
const WINTER_OFFSET = 3 * SEASON_DAYS;
const template = (id: string): GoalTemplate => {
  const t = GOAL_TEMPLATES.find((x) => x.id === id);
  if (!t) throw new Error(`No goal template ${id}`);
  return t;
};

export function newGoals(): GameState['goals'] {
  return { active: [], completed: [], doneYear: {}, notices: [], ambitions: newAmbitions() };
}

export function newAmbitions(): GameState['goals']['ambitions'] {
  return { completed: [], traded: false };
}

const freePlots = (s: GameState) => s.plots.filter((p) => !plotBuilt(s, p)).length;
/** A stockpile target as a round number, in steps of `goals.roundTo`. */
const roundTarget = (n: number) => Math.round(n / balance.goals.roundTo) * balance.goals.roundTo;

/** The best skill (as a percentage) among villagers working the job. */
const bestSkill = (s: GameState, job: string) => Math.round(Math.max(0, ...s.villagers.filter((v) => v.job === job).map((v) => (v.skills as Record<string, number>)[job] ?? 0)) * 100);

/** What the goal asks for and how far the village has got. */
export function goalProgress(s: GameState, g: Goal): { have: number; need: number } {
  const t = template(g.id);
  const need = g.target;
  let have = 0;
  switch (g.kind) {
    case 'stockpile':
      have = Math.floor(s.resources[t.resource!]);
      break;
    case 'product':
      have = Math.floor(stockOf(s, t.product!));
      break;
    case 'build':
      // Fields join and are cut up, so it is the land sown since that counts, a whole field's worth at a time.
      have = t.building === 'field' ? Math.floor(sownFields(s) - g.baseline + 1e-3) : (s.built[t.building!] ?? 0) - g.baseline;
      break;
    case 'people':
      have = t.metric === 'skill' ? bestSkill(s, t.job!) : activeFamilies(s).length - g.baseline;
      break;
    case 'festival':
      if (g.festival) {
        const done = s.festival.history?.find((h) => h.id === g.festival && h.held && h.day >= g.startDay);
        have = done ? done.score : 0;
        break;
      }
      have = s.festival.last && s.festival.last.day >= g.startDay ? s.festival.last.score : 0;
      break;
    case 'land':
      have = t.metric === 'plant' ? plantedSince(s, g.startDay) - g.baseline : Math.round(exploredFraction(s) * 100 - g.baseline);
      break;
  }
  return { have: Math.max(0, Math.min(have, need)), need };
}

const isComplete = (s: GameState, g: Goal) => {
  const p = goalProgress(s, g);
  return p.have >= p.need;
};

/** A goal comes back the year after it was completed (`repeatable` ones at any time). */
const doneThisYear = (s: GameState, t: GoalTemplate) => !t.repeatable && s.goals.doneYear[t.id] === calendarOf(s.day).year;

/** The template's target, raised by `goals.repeatRaise` for each earlier completion, at most `goals.repeatMaxRaises` times. */
function targetOf(s: GameState, t: GoalTemplate): number {
  const raises = Math.min(s.goals.completed.filter((id) => id === t.id).length, balance.goals.repeatMaxRaises);
  const factor = 1 + balance.goals.repeatRaise * raises;
  if (t.kind === 'stockpile') return roundTarget((t.base! + t.perPerson! * s.villagers.length) * factor);
  return Math.min(Math.ceil(t.target! * factor), ceilingOf(t));
}

/** The most a goal may ever ask for: the template's `max`, and for skill no more than anyone can learn. */
const ceilingOf = (t: GoalTemplate): number => (t.metric === 'skill' ? Math.round(balance.work.maxSkill * 100) : (t.max ?? Infinity));

/** The templates whose conditions hold now: right season, not already active or done, and something sensible to ask for. */
export function eligibleTemplates(s: GameState): GoalTemplate[] {
  const season = calendarOf(s.day).season;
  return GOAL_TEMPLATES.filter((t) => {
    if (s.goals.active.some((g) => g.id === t.id) || doneThisYear(s, t)) return false;
    if (t.seasons && !t.seasons.includes(season)) return false;
    if (t.kind === 'festival' && !t.daysBefore && activeFamilies(s).length < balance.festival.minFamilies) return false;
    switch (t.kind) {
      case 'stockpile':
        // Not already met, and within what the stores can hold.
        return s.resources[t.resource!] < targetOf(s, t) && targetOf(s, t) <= storageCap(s);
      case 'product': {
        const learned = productDefs()[t.product!]?.learnedWith;
        return !!learned && s.progression.taken.includes(learned) && stockOf(s, t.product!) < targetOf(s, t) && targetOf(s, t) <= storageCap(s);
      }
      case 'build':
        if (!isUnlocked(s, t.building!)) return false;
        return BUILDING_SPECS[t.building!].rule !== 'plot' || freePlots(s) > 0;
      case 'people':
        if (t.metric === 'skill') return s.villagers.some((v) => v.job === t.job) && bestSkill(s, t.job!) < targetOf(s, t);
        // A family needs a house to settle in: an empty one or a plot to build one on.
        return freePlots(s) > 0 || s.buildings.some((b) => b.kind === 'house' && b.done && b.familyId === undefined);
      case 'land':
        return t.metric === 'explore' ? exploredFraction(s) * 100 + targetOf(s, t) <= 100 : s.resources.wood >= balance.nodes.plant.cost.wood * targetOf(s, t);
      case 'festival': {
        if (t.daysBefore) {
          const next = upcomingFestivals(s, 1)[0];
          if (!next || next.daysLeft > t.daysBefore || !canHold(s, festivalById(next.id))) return false;
          return !s.goals.active.some((g) => g.kind === 'festival');
        }
        // The festival needs a village green: offer the goal once one stands (or is going up).
        return s.buildings.some((b) => b.kind === 'green');
      }
      default:
        return true;
    }
  });
}

/** The day an unfinished goal lapses, if it does. */
function endsOn(s: GameState, until: GoalTemplate['until']): number | undefined {
  if (until === 'seasonEnd') return (Math.floor(s.day / SEASON_DAYS) + 1) * SEASON_DAYS;
  if (until === 'winter') return Math.floor(s.day / YEAR_DAYS) * YEAR_DAYS + WINTER_OFFSET;
  return undefined;
}

/** Planted trees from `day` on. Older ones are left out, so cutting one down takes nothing off a goal's count. */
function plantedSince(s: GameState, day: number): number {
  return s.nodes.filter((n) => n.plantedOn !== undefined && n.plantedOn >= day).length;
}

function baselineOf(s: GameState, t: GoalTemplate): number {
  if (t.kind === 'build') return t.building === 'field' ? sownFields(s) : (s.built[t.building!] ?? 0);
  if (t.metric === 'families') return activeFamilies(s).length;
  if (t.metric === 'explore') return exploredFraction(s) * 100;
  // What was already planted today, before the goal was set.
  if (t.metric === 'plant') return plantedSince(s, s.day);
  return 0;
}

const goalText = (t: GoalTemplate, target: number, festival?: string) =>
  ((target > 1 && t.textMany) || t.text).replace('{target}', String(target)).replace('{festival}', festival ?? 'festival');

function makeGoal(s: GameState, t: GoalTemplate): Goal {
  const soon = t.daysBefore ? upcomingFestivals(s, 1)[0] : undefined;
  const target = soon ? festivalTiers(festivalById(soon.id)).poorBelow : targetOf(s, t);
  const until = soon ? soon.day + 1 : endsOn(s, t.until);
  return {
    id: t.id,
    kind: t.kind,
    text: goalText(t, target, soon?.name),
    ...(soon ? { festival: soon.id } : {}),
    target,
    reward: t.reward,
    startDay: s.day,
    baseline: baselineOf(s, t),
    ...(until !== undefined && until > s.day ? { endsOn: until } : {}),
  };
}

/** Makes a goal from a template and makes it active (used by the picker, and by tests). */
export function startGoal(s: GameState, id: string): Goal {
  const g = makeGoal(s, template(id));
  s.goals.active.push(g);
  return g;
}

/** Chooses up to `count` goals from those eligible, at random from `rng`, preferring kinds that are not yet active. */
export function pickGoals(s: GameState, rng: () => number, count: number, skip: string[] = []): Goal[] {
  const pool = eligibleTemplates(s).filter((t) => !skip.includes(t.id));
  for (let i = pool.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [pool[i], pool[j]] = [pool[j], pool[i]];
  }
  const kinds = new Set(s.goals.active.map((g) => g.kind));
  const chosen: GoalTemplate[] = [];
  // First one of each kind not yet on the strip, then whatever is left.
  for (const t of pool) {
    if (chosen.length >= count) break;
    if (!kinds.has(t.kind)) {
      chosen.push(t);
      kinds.add(t.kind);
    }
  }
  for (const t of pool) if (chosen.length < count && !chosen.includes(t)) chosen.push(t);
  return chosen.map((t) => makeGoal(s, t));
}

/**
 * Tops the active goals up to `balance.goals.count`, never with one of `skip` (those that lapsed today). The draw depends only on the
 * seed, the day and what is done, so it is reproducible.
 */
export function fillGoals(s: GameState, skip: string[] = []): void {
  const missing = balance.goals.count - s.goals.active.length;
  if (missing <= 0) return;
  const rng = createRng((s.rngSeed ^ Math.imul(s.day + 1, 0x9e3779b1) ^ Math.imul(s.goals.completed.length + 1, 0x85ebca6b)) >>> 0);
  s.goals.active.push(...pickGoals(s, rng, missing, skip));
}

function finish(s: GameState, g: Goal): void {
  s.goals.active = s.goals.active.filter((x) => x !== g);
  s.goals.completed.push(g.id);
  s.goals.doneYear[g.id] = calendarOf(s.day).year;
  grantRenown(s, g.reward, `goal reached: ${g.text}`);
  s.goals.notices.push({ id: g.id, text: g.text, reward: g.reward });
  if (s.goals.notices.length > balance.goals.maxNotices) s.goals.notices.shift();
}

/** Completes every active goal that has been met. Runs each day and after each successful command. */
export function checkGoals(s: GameState): void {
  dropUnknown(s);
  for (const g of [...s.goals.active]) if (isComplete(s, g)) finish(s, g);
  checkAmbitions(s);
}

/** Puts the goal with this id on the strip (an event's gift), unless it is already active or done this year. Returns whether it was added. */
export function addGoal(s: GameState, id: string): boolean {
  const t = GOAL_TEMPLATES.find((x) => x.id === id);
  if (!t || s.goals.active.some((g) => g.id === id) || doneThisYear(s, t)) return false;
  s.goals.active.push(makeGoal(s, t));
  return true;
}

/** Completes an active goal whether or not it is met (dev tool). Returns false when no such goal is active. */
export function completeGoal(s: GameState, id: string): boolean {
  const g = s.goals.active.find((x) => x.id === id);
  if (g) finish(s, g);
  return !!g;
}

/**
 * A save may hold a goal whose template a later version removed: drop it rather than fail on it. One saved asking for more skill
 * than anyone can reach is brought down to what they can.
 */
export function dropUnknown(s: GameState): void {
  s.goals.active = s.goals.active.filter((g) => GOAL_TEMPLATES.some((t) => t.id === g.id));
  for (const g of s.goals.active) {
    const t = template(g.id);
    if (t.metric !== 'skill' || g.target <= ceilingOf(t)) continue;
    g.target = ceilingOf(t);
    g.text = goalText(t, g.target);
  }
}

/** Drops goals whose time is up and returns their ids. There is no penalty: a lapsed goal is simply replaced. */
export function expireGoals(s: GameState): string[] {
  dropUnknown(s);
  const lapsed = s.goals.active.filter((g) => g.endsOn !== undefined && s.day >= g.endsOn);
  s.goals.active = s.goals.active.filter((g) => !lapsed.includes(g));
  return lapsed.map((g) => g.id);
}

const ambition = (id: string): AmbitionTemplate | undefined => AMBITION_TEMPLATES.find((a) => a.id === id);

/** Out of reach for good. Kept apart from the progress, which costs more to work out (the beauty score walks the whole village). */
/** A village of one people carries no deals, and neighbours who are all one people (or Saxon) never need one. */
const canGoBetween = (s: GameState) => !s.identity && new Set(s.neighbours.map((n) => n.culture).filter((c) => c !== 'saxon')).size > 1;
const isBroken = (s: GameState, a: AmbitionTemplate): boolean =>
  (a.metric === 'selfSufficient' && s.goals.ambitions.traded) || (a.metric === 'brokered' && !canGoBetween(s)) || (a.metric === 'danceWins' && !competes(s)) || (a.metric === 'marketTown' && !ambitious(s));

/** The ambitions the player can see: their systems exist, they are not achieved, and none is out of reach for good. */
export function availableAmbitions(s: GameState): AmbitionTemplate[] {
  return AMBITION_TEMPLATES.filter((a) => (!a.needs || SYSTEMS.has(a.needs)) && !s.goals.ambitions.completed.includes(a.id) && !isBroken(s, a));
}

/** The most generations of one family line: those living now, or more if the village has had more. */
const generations = (s: GameState) => s.villagers.reduce((m, v) => Math.max(m, generationOf(s, v)), Math.max(1, s.goals.ambitions.generations ?? 1));

/** Days the village could have traded and did not: none before the market first opened. */
const daysUntraded = (s: GameState) => (s.goals.ambitions.marketSince === undefined ? 0 : s.day - s.goals.ambitions.marketSince);

/** How far the village has got with an ambition. `broken` means it can no longer be achieved. */
export function ambitionProgress(s: GameState, id: string): { have: number; need: number; broken: boolean } {
  const a = ambition(id);
  if (!a) return { have: 0, need: 1, broken: false };
  switch (a.metric) {
    case 'population':
      return { have: Math.min(s.villagers.length, a.target), need: a.target, broken: false };
    case 'generations':
      return { have: Math.min(generations(s), a.target), need: a.target, broken: false };
    case 'selfSufficient': {
      const need = a.target * YEAR_DAYS;
      return { have: s.goals.ambitions.traded ? 0 : Math.min(daysUntraded(s), need), need, broken: isBroken(s, a) };
    }
    case 'famousProduct':
      return { have: Math.min(bestFameLevel(s), a.target), need: a.target, broken: false };
    case 'prettiest':
      return { have: Math.min(beautyOf(s), a.target), need: a.target, broken: false };
    case 'marketTown':
      return { have: Math.min(s.regional?.hosted ?? 0, a.target), need: a.target, broken: false };
    case 'danceWins':
      return { have: Math.min(s.regional?.danceWins ?? 0, a.target), need: a.target, broken: false };
    case 'brokered':
      return { have: Math.min(s.regional?.brokered ?? 0, a.target), need: a.target, broken: false };
    default:
      return { have: 0, need: a.target, broken: false };
  }
}

/** Achieves every available ambition that is met: a large Renown reward, a chronicle line and a big celebration. */
function checkAmbitions(s: GameState): void {
  s.goals.ambitions.generations = generations(s); // remembered, so losing the youngest does not take it back
  const pinned = s.goals.ambitions.pinned;
  if (pinned && !availableAmbitions(s).some((a) => a.id === pinned)) delete s.goals.ambitions.pinned;
  for (const a of availableAmbitions(s)) {
    const p = ambitionProgress(s, a.id);
    if (p.have < p.need) continue;
    s.goals.ambitions.completed.push(a.id);
    if (s.goals.ambitions.pinned === a.id) delete s.goals.ambitions.pinned;
    addLog(s, 'growth', `${a.done}.`, { chronicle: true, topic: a.text });
    grantRenown(s, a.reward, `ambition achieved: ${a.text}`, a.text);
    s.goals.notices.push({ id: a.id, text: a.text, reward: a.reward, big: true });
    if (s.goals.notices.length > balance.goals.maxNotices) s.goals.notices.shift();
  }
}

/** Pins an ambition to show in the goals strip, or unpins with `null`. */
export function pinAmbition(s: GameState, id: string | null): string | null {
  if (id === null) {
    delete s.goals.ambitions.pinned;
    return null;
  }
  if (!ambition(id)) return 'There is no such ambition';
  if (!availableAmbitions(s).some((a) => a.id === id)) return 'That ambition is not open to the village';
  s.goals.ambitions.pinned = id;
  return null;
}
