import { newcomerWeights } from './welcoming';
import { newcomerOrigin } from './regionalStyles';
import { storageCap } from './building';
import { BUILDING_LABELS } from './buildingLabels';
import type { BuildingKind } from './map';
import balance from './balance.json';
import { calendar, FESTIVALS } from './festivalCalendar';
import families from './families.json';
import { beautyOf, newcomerBeauty, cleanStreetNeed, streetIsClean } from './beauty';
import { grantRenown } from './renown';
import { activePerks, isMixedVillage } from './cultures';
import { familyName, nameOfSex } from './names';
import { visitorRemarks } from './visitors';
import { fameLevel, fameProducts, famousTrades, recordPrize } from './fame';
import { blendCraft, storedCraft } from './craft';
import { cellarWine, goodEnoughForFame, wineQuality } from './vintage';
import { nextRandom } from './rng';
import { surnameOptions, takenSurnames, waitingFamilies } from './surnames';
import { addStock, goodName, hasLearned, isProduct, productDefs, stockOf } from './workshops';
import { activeFamilies, addLog, ageGroupOf, marryFoundingCouple, type Culture, type Family, type FamilyCandidate, type FestivalResultCard, type GameState, type WorkJob, tradeJobs } from './state';
import { calendarOf, capitalise, SEASONS, YEAR_DAYS, type Season } from './calendar';
import { familyFoodNeed, fonoWarm, leave } from './winter';
import { fonoWellAttended, isYoung } from './fonoAttendance';
import { storiesFor } from './festivalStories';

export { FESTIVALS, resetFestivalCalendar, setFestivalCalendar } from './festivalCalendar';

const F = balance.festival;

export type FestivalRequirement = 'green' | 'musician' | 'feast' | 'singers' | 'warmFono' | 'well' | 'street' | 'firewood' | 'flowers';

/** One festival of the calendar, as written in `festivals.json`. Numbers left out fall back to `balance.festival`. */
export interface FestivalDef {
  id: string;
  season: Season;
  /** Day of the season it falls on, counting from 1. */
  day: number;
  /** A village with fewer families does not hold it at all. Below `balance.festival.minFamilies` it is a small festival: no newcomers, tier capped at great. */
  minFamilies: number;
  /** When set, only a village with a family of one of these cultures holds it. */
  cultures?: Culture[];
  /** When set, only a village with a finished building of this kind holds it. */
  needs?: BuildingKind;
  /** Added to the feast when the village has a finished press house. */
  pressPoints?: number;
  requirements: FestivalRequirement[];
  /** Which parts count towards the score, and their weight. */
  score: { feast?: number; music?: number; houses?: number; singers?: number; warmth?: number };
  /** `houses`: the villagers do not gather at the green; the singers walk from house to house in the evening. */
  walk?: 'houses';
  /** The dancers wear masks to the green, and everyone who gathers does when the `masks` choice was made. */
  masks?: boolean;
  /** Girls and unmarried young women wear flower crowns (see `festivalCrowned`). */
  crowns?: boolean;
  /** A walk past the houses behind a dressed cart, when the village bought the `parade` choice (`parade.ts`). */
  parade?: boolean;
  /** What is heard when it is held, in place of the usual festival fanfare. */
  sound?: 'carol';
  /** Where the names and customs come from, until a reviewer has checked them. */
  source?: string;
  /** Things the player can spend on to raise the score: two or three for any village, plus cultures' customs and products. */
  choices?: FestivalChoice[];
  /** Days every family feels the festival's joy, by score tier (0 poor .. 3 legendary). */
  mood?: number[];
  tiers?: { poorBelow: number; oneFamily: number; twoFamilies: number };
  /** Renown per score tier. */
  renown?: number;
  /** Families offered by score tier (0 poor, 1 good, 2 great, 3 legendary); the player welcomes one fewer than are offered. */
  newcomers: number[];
  /** What the festival is called; the name of the village's biggest culture wins over `default`. */
  names: { default: string } & Partial<Record<Culture, string>>;
  /** False for a festival that has no feast: it leaves the food set aside for the next one that has. */
  feast?: boolean;
  /** Names, dates and customs are unchecked by a folklore reviewer until this is true. */
  checked: boolean;
}

/** One way to get ready: spend `cost` now (until the day, it can be undone) to add `points` to a part of the score. */
export interface FestivalChoice {
  id: string;
  /** Short and with the price, like 'Bigger bonfire: 40 wood'. */
  label: string;
  part: 'feast' | 'music' | 'houses' | 'decor' | 'warmth';
  points: number;
  /** Resources or products (ids in `balance.products`) the choice uses up. */
  cost: Partial<Record<string, number>>;
  /** A custom of these cultures: offered only to a village with a family of one of them. */
  cultures?: Culture[];
  /** Another choice of the same night that does the same job: only one of the two can be prepared. */
  insteadOf?: string;
  /** Why the other one is refused, said with `insteadOf`. */
  clash?: string;
}

/** Why a choice cannot join what is already prepared, or null. */
export function clashProblem(state: GameState, id: string, choice: FestivalChoice): string | null {
  const made = state.festival.prepared?.[id] ?? [];
  const other = festivalChoices(id).find((c) => made.includes(c.id) && (c.id === choice.insteadOf || c.insteadOf === choice.id));
  return other ? (choice.clash ?? other.clash!) : null;
}

/** The festival with this id, or the harvest festival when the id is not in the data (an old save); for what the UI shows. */
export function festivalOrHarvest(id: string | undefined): FestivalDef {
  return calendar.find((d) => d.id === id) ?? festivalById('harvest');
}

export function festivalCalendar(): readonly FestivalDef[] {
  return calendar;
}

export function festivalById(id: string): FestivalDef {
  const def = calendar.find((d) => d.id === id);
  if (!def) throw new Error(`Unknown festival ${id}`);
  return def;
}

/** The score thresholds of a festival; those it leaves out are the harvest festival's, from `balance.festival`. */
export function festivalTiers(def: FestivalDef) {
  return def.tiers ?? { poorBelow: F.poorBelow, oneFamily: F.oneFamily, twoFamilies: F.twoFamilies };
}

/** The day index a festival falls on within the year that holds `yearStart`. */
function dayInYear(def: FestivalDef, yearStart: number): number {
  return yearStart + SEASONS.indexOf(def.season) * balance.daysPerSeason + def.day - 1;
}

/** The first festival after today, from the calendar. */
/** The first festival after today that the village can hold; none when it can hold none. */
export function festivalNext(state: GameState): { id: string; day: number } | undefined {
  let best: { id: string; day: number } | undefined;
  for (let year = Math.floor(state.day / YEAR_DAYS); year <= Math.floor(state.day / YEAR_DAYS) + 1; year++) {
    for (const def of calendar) {
      const day = dayInYear(def, year * YEAR_DAYS);
      if (day > state.day && canHold(state, def) && (!best || day < best.day)) best = { id: def.id, day };
    }
  }
  return best;
}

/** The cultures of the village's families, the biggest first. */
function villageCultures(state: GameState): Culture[] {
  const counts = new Map<Culture, number>();
  for (const f of activeFamilies(state)) counts.set(f.culture, (counts.get(f.culture) ?? 0) + 1);
  return [...counts.entries()].sort((a, b) => b[1] - a[1]).map(([c]) => c);
}

export function festivalName(state: GameState, def: FestivalDef): string {
  const top = villageCultures(state)[0];
  return (top && def.names[top]) || def.names.default;
}

/** The other names the village's cultures that keep this festival have for it. */
export function otherFestivalNames(state: GameState, def: FestivalDef): string[] {
  const names = villageCultures(state)
    .filter((c) => !def.cultures || def.cultures.includes(c))
    .flatMap((c) => def.names[c] ?? []);
  return [...new Set(names)].filter((n) => n !== festivalName(state, def));
}

/** What was paid for a prepared choice; a save from before prices were kept has the price in the data. */
function pricePaid(state: GameState, id: string, choiceId: string): Partial<Record<string, number>> {
  return state.festival.paid?.[id]?.[choiceId] ?? festivalChoices(id).find((c) => c.id === choiceId)?.cost ?? {};
}

/** The wood already spent on a festival's preparation choices; it is the bonfire, and is given back if the festival is cancelled. */
function woodPrepared(state: GameState, id: string): number {
  const made = state.festival.prepared?.[id] ?? [];
  return made.reduce((sum, c) => sum + (pricePaid(state, id, c).wood ?? 0), 0);
}

/** Who sings at the carolling: the young singles and the musicians, old enough for the fonó. */
export function carolSingers(state: GameState): GameState['villagers'] {
  return state.villagers.filter((v) => v.age >= balance.fono.minAge && (v.job === 'musician' || isYoung(v)));
}

/** The record of the festival held today, if any. */
function festivalToday(state: GameState) {
  // Asked for every villager on every frame, so read back only through today's entries: the history is in day order.
  const history = state.festival.history ?? [];
  for (let i = history.length - 1; i >= 0; i--) {
    if (history[i].held && history[i].day === state.day) return history[i];
    if (history[i].day < state.day) break;
  }
  return undefined;
}

/** The choices made ready for the festival held today. */
export function choicesToday(state: GameState): string[] {
  return festivalToday(state)?.choices ?? [];
}

/** Whether this choice was made ready for the festival held today. */
export function preparedToday(state: GameState, choiceId: string): boolean {
  return choicesToday(state).includes(choiceId);
}

/** Whether there is a walking parade this evening. */
export function paradeToday(state: GameState): boolean {
  const id = festivalIdToday(state);
  return !!id && !!festivalById(id).parade && preparedToday(state, 'parade');
}

/**
 * Whether this villager is one of today's carol singers: one of those counted when the carolling was held, whatever has
 * happened to them since. (A save from before they were kept has whoever would sing now.)
 */
export function singsToday(state: GameState, villagerId: number): boolean {
  const today = festivalToday(state);
  if (!today || festivalById(today.id).walk !== 'houses') return false;
  return today.singers?.includes(villagerId) ?? carolSingers(state).some((v) => v.id === villagerId);
}

const REQUIREMENTS: Record<FestivalRequirement, { label: string; problem: string | ((state: GameState) => string); met: (state: GameState, id: string) => boolean }> = {
  green: { label: 'A village green', problem: 'Build a village green', met: (s) => s.buildings.some((b) => b.kind === 'green' && b.done) },
  musician: { label: 'A musician', problem: 'Assign at least one musician', met: (s) => s.villagers.some((v) => v.job === 'musician') },
  singers: { label: 'Two young singers', problem: 'Find at least two young singers', met: (s) => carolSingers(s).length >= 2 },
  warmFono: { label: 'A warm spinning house (in winter)', problem: 'Warm the spinning house', met: (s) => s.buildings.some((b) => b.kind === 'spinningHouse' && b.done) && fonoWarm(s) },
  firewood: { label: 'Firewood for the bonfire', problem: 'Stack firewood for the bonfire', met: (s, id) => s.resources.wood + woodPrepared(s, id) >= F.firewood }, // wood a choice has already taken still counts
  flowers: {
    label: 'Flowers for the wreaths',
    problem: 'Have a child or a field to pick flowers for the wreaths',
    // Children pick them in the meadow, or they come from the gardens.
    met: (s) => s.villagers.some((v) => ageGroupOf(v) === 'child') || s.buildings.some((b) => b.kind === 'field' && b.done),
  },
  well: { label: 'A well', problem: 'Build a well', met: (s) => s.buildings.some((b) => b.kind === 'well' && b.done) },
  // A tidy main street is one that passes enough houses (the beauty score's tidy streets).
  street: { label: 'A street past the houses', problem: (s) => {
      const need = cleanStreetNeed(s);
      return need === 1 ? 'Lay a street past your house' : `Lay a street past at least ${need} houses`;
    }, met: (s) => streetIsClean(s) },
  feast: { label: 'Food set aside for the feast', problem: 'Set food aside for the feast', met: (s) => s.festival.feast > 0 },
};

export function festivalProblems(state: GameState, id = 'harvest'): string[] {
  return festivalById(id)
    .requirements.filter((r) => !REQUIREMENTS[r].met(state, id))
    .map((r) => {
      const { problem } = REQUIREMENTS[r];
      return typeof problem === 'string' ? problem : problem(state);
    });
}

/** The festivals ahead, soonest first (at most `limit`), with the name the village would use and the days left. */
export function upcomingFestivals(state: GameState, limit = 3): { id: string; name: string; day: number; daysLeft: number }[] {
  const year = Math.floor(state.day / YEAR_DAYS);
  const all: { id: string; name: string; day: number; daysLeft: number }[] = [];
  for (let y = year; y <= year + 1; y++) {
    for (const def of calendar) {
      const day = dayInYear(def, y * YEAR_DAYS);
      if (day > state.day && canHold(state, def)) all.push({ id: def.id, name: festivalName(state, def), day, daysLeft: day - state.day });
    }
  }
  return all.sort((a, b) => a.day - b.day).slice(0, limit);
}

/** What a festival asks for, each marked met or missing. */
export function festivalReadiness(state: GameState, id: string): { label: string; met: boolean }[] {
  return festivalById(id).requirements.map((r) => ({ label: REQUIREMENTS[r].label, met: REQUIREMENTS[r].met(state, id) }));
}

/** The score expected now, its tier, and what the next tier asks for. A small village's tier is capped at great. */
export function festivalExpectation(state: GameState, id: string) {
  const score = festivalScore(state, id);
  const small = activeFamilies(state).length < F.minFamilies;
  const tier = Math.min(tierIn(id, score.total), small ? 2 : 3);
  const t = festivalTiers(festivalById(id));
  const thresholds = [t.poorBelow, t.oneFamily, t.twoFamilies];
  const nextAt = tier < (small ? 2 : 3) ? thresholds[tier] : undefined;
  return {
    score,
    tier,
    tierName: festivalTierName(tier),
    next: nextAt === undefined ? undefined : { name: festivalTierName(tier + 1), at: nextAt, missing: Math.max(0, nextAt - score.total) },
  };
}

/** Cautions that do not stop the festival: the feast should not eat the food needed to get through winter. */
export function festivalWarnings(state: GameState, id?: string): string[] {
  if (id && calendar.find((d) => d.id === id)?.feast === false) return []; // this festival eats no food
  const feast = Math.max(0, Math.min(state.festival.feast, state.resources.food));
  const bread = breadOnTable(state, id ?? 'harvest');
  if (feast <= 0 && bread <= 0) return [];
  const left = state.resources.food - feast;
  const breadLeft = (state.products.bread ?? 0) - bread;
  const need = Math.ceil(activeFamilies(state).reduce((n, f) => n + familyFoodNeed(state, f), 0) * balance.daysPerSeason);
  if (left + breadLeft * balance.food.breadValue >= need) return [];
  const stores = Math.round(breadLeft) > 0 ? `${Math.round(left)} food and ${Math.round(breadLeft)} bread are left` : `${Math.round(left)} food is left`;
  return [`After the feast ${stores}, and a winter needs about ${need}`];
}

/** The choices a festival offers; none for an unknown festival or one that leaves them out. */
export function festivalChoices(id: string): FestivalChoice[] {
  return calendar.find((d) => d.id === id)?.choices ?? [];
}

/** Whether a family in the village keeps the custom of this choice. */
function keepsCustom(state: GameState, c: FestivalChoice): boolean {
  return !c.cultures || activeFamilies(state).some((f) => c.cultures!.includes(f.culture));
}

/**
 * The choices to list for this village: a culture's custom needs a family of it, and one that costs a product waits until
 * the village has learned to make it. A prepared one stays, so it can be taken back.
 */
export function offeredChoices(state: GameState, id: string): FestivalChoice[] {
  const made = state.festival.prepared?.[id] ?? [];
  return festivalChoices(id).filter((c) => made.includes(c.id) || (keepsCustom(state, c) && Object.keys(c.cost).every((r) => !isProduct(r) || hasLearned(state, r))));
}

/** 0 poor, 1 good, 2 great, 3 legendary. */
export function festivalTierName(tier: number): string {
  return ['poor', 'good', 'great', 'legendary'][tier] ?? 'poor';
}

/** The points the choices made for a festival add to each part of its score. */
function choicePoints(state: GameState, id: string): Record<FestivalChoice['part'], number> {
  const points = { feast: 0, music: 0, houses: 0, decor: 0, warmth: 0 };
  const made = state.festival.prepared?.[id] ?? [];
  for (const c of festivalChoices(id)) if (made.includes(c.id)) points[c.part] += c.points;
  const band = state.festival.musicBonus;
  if (band && band.id === id && state.day <= band.day) points.music += band.points;
  return points;
}

function preparable(state: GameState, id: string): string | null {
  if (state.festival.next?.id !== id) return 'Only the next festival can be prepared';
  if (state.day >= state.festival.next.day) return 'The day has come: it is too late to change the preparations';
  return null;
}

/** The quality of the wine a prepared choice spent. */
function paidWine(state: GameState, id: string, choiceId: string): number {
  return state.festival.paidWine?.[id]?.[choiceId] ?? wineQuality(state);
}

function notePaidWine(state: GameState, id: string, choiceId: string): void {
  ((state.festival.paidWine ??= {})[id] ??= {})[choiceId] = wineQuality(state);
}

/** An older save kept no quality for the wine already set aside: it is judged once, when loaded. */
export function judgePreparedWine(state: GameState): void {
  for (const [id, made] of Object.entries(state.festival.prepared ?? {})) {
    for (const c of made) if ('wine' in pricePaid(state, id, c) && state.festival.paidWine?.[id]?.[c] === undefined) notePaidWine(state, id, c);
  }
}

/** Spends a choice's cost at once; it can be undone (and is refunded) until the festival's day. */
export function prepareFestival(state: GameState, id: string, choiceId: string): string | null {
  const choice = festivalChoices(id).find((c) => c.id === choiceId);
  if (!choice) return 'There is no such preparation';
  const late = preparable(state, id);
  if (late) return late;
  const def = festivalById(id);
  if (def.needs && !hasBuilt(state, def.needs)) return `The village has no ${BUILDING_LABELS[def.needs].toLowerCase()} for this festival`;
  if (!canHold(state, def)) return 'The village is too small to hold this festival';
  if (!keepsCustom(state, choice)) return 'No family here keeps this custom';
  if (state.festival.prepared?.[id]?.includes(choiceId)) return 'Already prepared';
  const clash = clashProblem(state, id, choice);
  if (clash) return clash;
  for (const [r, n] of Object.entries(choice.cost) as [string, number][]) {
    if (stockOf(state, r) < n) return `Not enough ${goodName(r).toLowerCase()} for ${choice.label}`;
  }
  if ('wine' in choice.cost) notePaidWine(state, id, choiceId);
  const spentCraft = Object.fromEntries(Object.keys(choice.cost).filter(isProduct).map((r) => [r, storedCraft(state, r)]));
  ((state.festival.paidCraft ??= {})[id] ??= {})[choiceId] = spentCraft;
  for (const [r, n] of Object.entries(choice.cost) as [string, number][]) addStock(state, r, -n);
  ((state.festival.prepared ??= {})[id] ??= []).push(choiceId);
  ((state.festival.paid ??= {})[id] ??= {})[choiceId] = { ...choice.cost };
  return null;
}

/**
 * Takes a choice back and refunds it in full. Also from a festival that stopped being the next one, when another came in
 * before it (a save from before the calendar grew, or a village grown big enough to hold one more).
 */
export function unprepareFestival(state: GameState, id: string, choiceId: string): string | null {
  if (!state.festival.prepared?.[id]?.includes(choiceId)) return 'That is not prepared';
  const late = state.festival.next?.id === id ? preparable(state, id) : null; // any other is still to come
  if (late) return late;
  refundChoices(state, id, [choiceId]);
  return null;
}

/** Bread on the table at a festival with a feast: as many loaves as the player set aside feast food for (so none is eaten unasked), each worth more than plain food. */
function breadOnTable(state: GameState, id: string): number {
  if (festivalById(id).feast === false || !festivalById(id).score.feast) return 0;
  return Math.min(state.products.bread ?? 0, state.festival.feast, balance.festival.breadMax);
}

/** The finished products on the table at a festival: bread at a feast, embroidery on show, anything a prepared choice spent. */
export function tableProducts(state: GameState, id: string): string[] {
  const on = new Set<string>();
  if (breadOnTable(state, id) > 0) on.add('bread');
  if (festivalChoices(id).some((c) => c.part === 'decor') && Math.floor(state.products.embroidery ?? 0) > 0) on.add('embroidery');
  const made = state.festival.prepared?.[id] ?? [];
  for (const c of festivalChoices(id)) if (made.includes(c.id)) for (const r of Object.keys(c.cost)) on.add(r);
  return fameProducts().filter((p) => on.has(p));
}

export function festivalScore(state: GameState, id = 'harvest'): { total: number; feast: number; music: number; houses: number; decor: number; warmth: number; spent: number; bread: number; breadPoints: number; embroidery: number; embroideryPoints: number; fame: number; press: number } {
  const w = festivalById(id).score;
  const extra = choicePoints(state, id);
  const spent = festivalById(id).feast === false ? 0 : Math.min(state.festival.feast, state.resources.food);
  const bread = breadOnTable(state, id);
  const breadPoints = bread * balance.festival.breadPoints * (w.feast ?? 0); // part of `feast`
  const press = hasBuilt(state, 'pressHouse') ? (festivalById(id).pressPoints ?? 0) : 0; // new must, part of `feast`
  const feast = spent * (w.feast ?? 0) * (1 + activePerks(state).romaFeast) + breadPoints + press + extra.feast;
  const music =
    (w.music ?? 0) *
      state.villagers
        .filter((v) => v.job === 'musician')
        .reduce((sum, v) => {
          const culture = state.families.find((f) => f.id === v.familyId)?.culture;
          return sum + (culture === 'roma' ? F.romaMusicianPoints : F.musicianPoints);
        }, 0) +
    (w.singers ?? 0) * carolSingers(state).length * F.singerPoints +
    extra.music;
  const houses =
    (w.houses ?? 0) * state.buildings.filter((b) => b.kind === 'house' && b.done && b.familyId !== undefined).length * F.pointsPerHouse +
    extra.houses;
  // Embroidery hung up for the day from the stores, a few points of decoration for each piece (it is shown, not used up).
  const decorates = festivalChoices(id).some((c) => c.part === 'decor');
  const embroidery = decorates ? Math.min(F.embroideryMax, Math.floor(state.products.embroidery ?? 0)) : 0;
  const embroideryPoints = embroidery * F.embroideryPoints; // part of `decor`
  const decor = extra.decor + embroideryPoints;
  const warmth = (w.warmth ?? 0) * (fonoWarm(state) ? F.warmthPoints + (fonoWellAttended(state) ? F.wellAttendedFonoPoints : 0) : 0) + extra.warmth;
  // A famous product on the table adds points for each level of its fame.
  const fame = tableProducts(state, id).reduce((sum, p) => sum + fameLevel(state, p) * balance.fame.festivalPointsPerLevel, 0);
  return { total: Math.round(feast + music + houses + decor + warmth + fame), feast, music, houses, decor, warmth, spent, bread, breadPoints, embroidery, embroideryPoints, fame, press };
}

/** 0 for a poor festival (it pays nothing), 1 good, 2 great (draws a family on the harvest festival), 3 legendary (draws two). */
export function festivalTier(score: number): number {
  // A swapped calendar may leave the harvest festival out: its thresholds are still the data's.
  return tierOf(calendar.find((d) => d.id === 'harvest') ?? FESTIVALS.find((d) => d.id === 'harvest')!, score);
}

function tierIn(id: string, score: number): number {
  return tierOf(festivalById(id), score);
}

function tierOf(def: FestivalDef, score: number): number {
  const t = festivalTiers(def);
  return score >= t.twoFamilies ? 3 : score >= t.oneFamily ? 2 : score >= t.poorBelow ? 1 : 0;
}

function pick<T>(state: GameState, list: T[]): T {
  return list[Math.floor(nextRandom(state) * list.length)];
}

function between(state: GameState, lo: number, hi: number): number {
  return lo + Math.floor(nextRandom(state) * (hi - lo + 1));
}

/** The first palette colour no family in the village, waiting for an answer or already offered, is wearing. */
function freeColor(state: GameState, others: FamilyCandidate[]): string {
  const used = new Set([...activeFamilies(state), ...waitingFamilies(state), ...others].map((f) => f.color));
  return families.colors.find((c) => !used.has(c)) ?? families.colors[(state.families.length + others.length) % families.colors.length];
}

/** Whether any family is left to ask to join unprompted. */
export function hasNewcomerName(state: GameState, others: FamilyCandidate[] = []): boolean {
  const taken = takenSurnames(state, others);
  return Object.keys(families.surnames).some((c) => surnameOptions(c as Culture, taken).length > 0);
}

/** A family that might ask to join, or undefined when no surname is left for one; `others` are the families already offered alongside it. */
export function generateCandidate(state: GameState, others: FamilyCandidate[] = [], wantedTrade?: WorkJob): FamilyCandidate | undefined {
  const taken = takenSurnames(state, others);
  const allCultures = Object.entries(newcomerWeights(state)) as [Culture, number][];
  // Drawn only from cultures that still have a name for it, so the draw never misses.
  const cultures = allCultures.filter(([c]) => surnameOptions(c, taken, wantedTrade).length > 0);
  if (cultures.length === 0) return undefined;
  const total = cultures.reduce((sum, [, w]) => sum + w, 0);
  let r = nextRandom(state) * total;
  let culture: Culture = cultures[0][0];
  for (const [c, w] of cultures) {
    if (r < w) {
      culture = c;
      break;
    }
    r -= w;
  }
  const { surname, trade } = pick(state, surnameOptions(culture, taken, wantedTrade));
  const [lo, hi] = culture === 'saxon' ? families.size.saxon : families.size.default;
  const size = between(state, lo, hi);
  const names = families.givenNames[culture];
  const named = (sex: 'f' | 'm') => nameOfSex(names, sex, () => nextRandom(state));
  const members: FamilyCandidate['members'] = [
    { name: named('m'), age: between(state, 24, 45), sex: 'm' },
    { name: named('f'), age: between(state, 22, 42), sex: 'f' },
  ];
  while (members.length < size) {
    const elder = members.length === 4 || (members.length === 2 && nextRandom(state) < 0.25);
    const sex = nextRandom(state) < balance.life.girlChance ? 'f' : 'm';
    members.push({ name: named(sex), age: elder ? between(state, 60, 70) : between(state, 2, 14), sex });
  }
  const [sLo, sHi] = families.newcomerTradeSkill;
  return {
    surname,
    culture,
    ...(culture === 'hungarian' && newcomerOrigin(state, surname)),
    trade: trade as WorkJob[],
    tradeSkill: Math.round((sLo + nextRandom(state) * (sHi - sLo)) * 100) / 100,
    color: freeColor(state, others),
    members,
  };
}

/** Gives back what was paid for these prepared choices (all of them unless named). */
function refundChoices(state: GameState, id: string, choiceIds = state.festival.prepared?.[id] ?? []): void {
  for (const choiceId of choiceIds) {
    for (const [r, n] of Object.entries(pricePaid(state, id, choiceId)) as [string, number][]) {
      if (r === 'wine') cellarWine(state, n, paidWine(state, id, choiceId));
      const quality = state.festival.paidCraft?.[id]?.[choiceId]?.[r];
      if (quality !== undefined) blendCraft(state, r, n, quality);
      addStock(state, r, n);
    }
    delete state.festival.paid?.[id]?.[choiceId];
    delete state.festival.paidWine?.[id]?.[choiceId];
    delete state.festival.paidCraft?.[id]?.[choiceId];
  }
  if (state.festival.prepared) state.festival.prepared[id] = (state.festival.prepared[id] ?? []).filter((c) => !choiceIds.includes(c));
}

function record(state: GameState, id: string, held: boolean, score: number, evening: { singers?: number[]; choices?: string[] } = {}): void {
  (state.festival.history ??= []).push({ id, day: state.day, held, score, ...evening });
}

const hasBuilt = (state: GameState, kind: BuildingKind) => state.buildings.some((b) => b.kind === kind && b.done);

/** Whether the village has enough families, of the right culture, and the building it needs, to hold `def`. */
export function canHold(state: GameState, def: FestivalDef): boolean {
  const families = activeFamilies(state);
  if (families.length < def.minFamilies) return false;
  if (def.needs && !hasBuilt(state, def.needs)) return false;
  return !def.cultures || families.some((f) => def.cultures!.includes(f.culture));
}

function fallsToday(state: GameState, def: FestivalDef): boolean {
  const { season, dayOfSeason } = calendarOf(state.day);
  return def.season === season && def.day === dayOfSeason;
}

/** A homestead (fewer families than the harvest festival asks for) with no green, for a festival held on the green, has not started to prepare: the festival passes without a notice, a result card or a pause. */
function isUnstarted(state: GameState, def: FestivalDef): boolean {
  return (
    def.requirements.includes('green') &&
    def.minFamilies < F.minFamilies &&
    activeFamilies(state).length < F.minFamilies &&
    !state.buildings.some((b) => b.kind === 'green')
  );
}

/** Holds every festival of the calendar that falls today, then looks up the next one. */
export function holdDueFestivals(state: GameState): void {
  for (const def of calendar) {
    if (!fallsToday(state, def)) continue;
    if (!canHold(state, def)) refundChoices(state, def.id); // the village shrank after it prepared: nothing is lost
    else if (isUnstarted(state, def)) refundChoices(state, def.id); // anything it prepared comes back
    else holdFestival(state, def.id);
  }
}

/** Whether a festival was held today, so the village gathers at the green. */
export function festivalHeldToday(state: GameState): boolean {
  return festivalIdToday(state) !== undefined;
}

/** The festival held today, if any. */
export function festivalIdToday(state: GameState): string | undefined {
  return festivalToday(state)?.id;
}

/** Keeps `festival.next` pointing at the next festival of the calendar. */
export function updateNextFestival(state: GameState): void {
  // What was bought for a festival the village can no longer hold could not be undone any more, so it comes back.
  for (const [id, made] of Object.entries(state.festival.prepared ?? {})) {
    const def = calendar.find((d) => d.id === id);
    if (!made.length || (def && canHold(state, def))) continue;
    refundChoices(state, id);
    const what = def ? `the ${festivalName(state, def)}` : 'a festival no longer held';
    addLog(state, 'festival', `The preparations for ${what} were put away; what they cost is back in store.`);
  }
  state.festival.next = festivalNext(state);
}

/** Runs on a festival's day. The harvest festival is the first entry of the calendar. */
export function holdFestival(state: GameState, id = 'harvest'): void {
  const def = festivalById(id);
  const name = festivalName(state, def);
  // A choice that has left the data since it was bought counts for nothing, so it is paid back.
  refundChoices(state, id, (state.festival.prepared?.[id] ?? []).filter((made) => !festivalChoices(id).some((c) => c.id === made)));
  const problems = festivalProblems(state, id);
  if (problems.length) {
    showResult(state, { name, held: false, score: 0, problems, parts: { feast: 0, music: 0, houses: 0 }, id });
    refundChoices(state, id); // nothing is lost on a festival that never happened
    record(state, id, false, 0);
    addLog(state, 'festival', `There was no ${name} this year.`);
    return;
  }
  const score = festivalScore(state, id);
  const onTable = tableProducts(state, id); // before the bread is eaten
  const burn = def.requirements.includes('firewood') ? Math.max(0, F.firewood - woodPrepared(state, id)) : 0; // the wood of its choices is already spent
  const choices = state.festival.prepared?.[id] ?? [];
  const goodWine = choices.every((c) => !('wine' in pricePaid(state, id, c)) || paidWine(state, id, c) >= balance.vineyard.fameQuality);
  if (state.festival.prepared) state.festival.prepared[id] = []; // spent for good
  delete state.festival.paid?.[id];
  delete state.festival.paidWine?.[id];
  state.resources.food -= score.spent; // the food eaten, whatever the feast counts for in the score
  if (score.bread > 0) state.products.bread -= score.bread; // the bread on the table is eaten too
  if (def.feast !== false) state.festival.feast = 0; // a festival without a feast leaves the food set aside for the next one
  state.resources.wood -= Math.min(burn, state.resources.wood); // the bonfire burns
  const tier = Math.min(tierIn(id, score.total), activeFamilies(state).length < F.minFamilies ? 2 : 3);
  const renown = (def.renown ?? balance.renown.festival) * tier;
  const joyDays = def.mood?.[tier] ?? 0;
  const { feast, music, houses, decor, warmth, fame, bread, breadPoints, embroidery, embroideryPoints, press } = score;
  const result: FestivalResultCard = { name, held: true, score: score.total, problems: [], parts: { feast, music, houses, decor, warmth, fame, bread, breadPoints, embroidery, embroideryPoints, press }, tier, id, renown, joyDays, stories: tellStories(state, def, choices) };
  showResult(state, result);
  if (id === 'harvest') state.festival.last = { day: state.day, score: score.total }; // read by goals, the market and winter as the harvest festival's result
  state.festival.held = (state.festival.held ?? 0) + 1;
  record(state, id, true, score.total, { ...(choices.length ? { choices } : {}), ...(def.walk === 'houses' ? { singers: carolSingers(state).map((v) => v.id) } : {}) });
  const famous = famousTrades(state, balance.fame.newcomerFromLevel); // before the prizes: a level won today draws from the next festival
  if (tier >= 2) for (const p of onTable) if (p === 'wine' ? goodWine : goodEnoughForFame(state, p)) recordPrize(state, p); // a great festival's prize goes to what was on the table
  addLog(state, 'festival', `The ${name} scored ${score.total}.`, { chronicle: true, topic: name });
  for (const story of result.stories ?? []) addLog(state, 'festival', story, { chronicle: true, topic: name });
  const small = activeFamilies(state).length < F.minFamilies;
  if (joyDays > 0) state.festival.joyUntilDay = Math.max(state.festival.joyUntilDay ?? 0, state.day + joyDays); // a shorter joy never cuts a longer one short
  // Once the joy of the day is in: the verdict judges the village as the festival leaves it.
  const visitors = visitorRemarks(state, id);
  if (visitors.length) {
    result.visitors = visitors;
    addLog(state, 'festival', `A visitor from ${visitors[0].from.replace(/^The /, 'the ')} said: “${visitors[0].text}”`);
  }
  grantRenown(state, renown, `the ${name}`, name);
  const offered = small ? 0 : def.newcomers[tier] ?? 0;
  if (offered === 0 || state.festival.offer) return; // families already waiting for an answer are not replaced
  const candidates: FamilyCandidate[] = [];
  const draw = (trade?: WorkJob) => {
    const c = generateCandidate(state, candidates, trade);
    if (c) candidates.push(c);
    return !!c;
  };
  for (let i = 0; i < offered; i++) draw();
  // A famous product draws one more family who wants that trade, and the village may welcome one more.
  const taken = takenSurnames(state, candidates);
  const trades = famous
    .map((p) => productDefs()[p].trade as WorkJob)
    .filter((t) => t && Object.values(families.surnames).some((list) => list.some((x) => x.trade.includes(t) && !taken.has(x.surname)))); // only trades with a family left to draw
  let picks = offered - 1;
  if (trades.length) {
    if (draw(trades[Math.floor(nextRandom(state) * trades.length)])) picks += 1;
  }
  // A very pretty village draws one more family, and the village may welcome one more.
  if (beautyOf(state) >= newcomerBeauty(state)) {
    if (draw()) picks += 1;
  }
  // A mixed village draws all sorts: it has more to choose from, though it welcomes no more. Drawn last, so it takes no
  // family name the draws above need.
  if (isMixedVillage(state)) for (let i = 0; i < balance.cultures.village.mixedExtraCandidates; i++) draw();
  if (candidates.length === 0) return;
  picks = Math.min(picks, candidates.length);
  state.festival.offer = { candidates, picks };
  result.offered = true;
}

/** Shows a festival's result card, or queues it behind the one not read yet. */
function showResult(state: GameState, result: FestivalResultCard): void {
  if (state.festival.result) (state.festival.later ??= []).push(result);
  else state.festival.result = result;
}

/** Whether the card of a festival that was held still waits to be read, on top or queued; the village stays festive until then. */
export function unreadFestivalHeld(state: GameState): boolean {
  const { result, later = [] } = state.festival;
  return Boolean(result?.held || later.some((r) => r.held));
}

/** The result card was read: the next one waiting, if any, takes its place. */
export function dismissFestival(state: GameState): null {
  state.festival.result = state.festival.later?.shift();
  return null;
}

/** How many cultures a festival tells of; carolling tells of every culture among its singers. */
const STORY_CULTURES = 2;

function tellStories(state: GameState, def: FestivalDef, choices: string[]): string[] {
  if (def.walk !== 'houses') {
    const cultures = villageCultures(state).filter((c) => !def.cultures || def.cultures.includes(c));
    return storiesFor(state, def.id, choices, cultures.slice(0, STORY_CULTURES));
  }
  const singing = new Set(carolSingers(state).flatMap((v) => state.families.find((f) => f.id === v.familyId)?.culture ?? []));
  return storiesFor(state, def.id, choices, [...singing]);
}

/** The food a newcomer brings from its own field: Roma families have little farmland and arrive without one. */
export function fieldFood(culture: Culture): number {
  return culture === 'roma' ? 0 : balance.cultures.newcomerFieldFood;
}

export function welcomeFamily(state: GameState, c: FamilyCandidate): Family {
  const fam: Family = {
    id: state.nextId++,
    surname: c.surname,
    culture: c.culture,
    style: c.style,
    trade: c.trade,
    color: c.color,
    tradeSkill: c.tradeSkill,
    joinedOnDay: state.day,
    cold: false,
    hungry: false,
    hardshipDays: 0,
    waitingSinceDay: state.day,
  };
  state.families.push(fam);
  for (const m of c.members) {
    state.villagers.push({
      id: state.nextId++,
      familyId: fam.id,
      name: m.name,
      age: m.age,
      job: 'idle',
      skills: Object.fromEntries(tradeJobs(fam).map((t) => [t, c.tradeSkill])),
      sex: m.sex,
    });
  }
  marryFoundingCouple(state, fam.id);
  addLog(state, 'people', `${capitalise(familyName(fam))} joined the village.`, { chronicle: true });
  addStock(state, 'food', Math.max(0, Math.min(fieldFood(c.culture), storageCap(state) - state.resources.food)));
  assignHouses(state);
  return fam;
}

/** Gives waiting families an empty finished house; those who wait too long leave. */
export function assignHouses(state: GameState): void {
  for (const f of activeFamilies(state)) {
    if (f.waitingSinceDay === undefined) continue;
    const house = state.buildings.find((b) => b.kind === 'house' && b.done && b.familyId === undefined);
    if (house) {
      house.familyId = f.id;
      f.waitingSinceDay = undefined;
      addLog(state, 'people', `${capitalise(familyName(f))} moved into their new house.`);
    } else if (!state.settings.cozy && state.day - f.waitingSinceDay >= balance.newcomerWaitDays) {
      leave(state, f, `${capitalise(familyName(f))} gave up waiting for a house and moved on.`);
    }
  }
}

/** A family asks to settle when there is a free house, in any season but winter (before the village can hold a festival). */
export function askToSettle(state: GameState): void {
  // A family lost to a neighbour is talked of for a while.
  if (state.settlers || state.day < (state.regional?.quietUntil ?? 0)) return;
  const free = state.buildings.some((b) => b.kind === 'house' && b.done && b.familyId === undefined);
  if (!free || activeFamilies(state).some((f) => f.waitingSinceDay !== undefined)) return;
  const candidate = generateCandidate(state);
  if (!candidate) return;
  state.settlers = candidate;
  addLog(state, 'people', `The ${candidate.surname} family asks to settle in the empty house.`);
}

/** Why these waiting families cannot be welcomed: a save from before surnames were reserved may hold one already borne (#788). */
function surnameClash(state: GameState, picked: FamilyCandidate[]): string | null {
  const borne = new Set(state.families.map((f) => f.surname));
  for (const { surname } of picked) {
    if (borne.has(surname)) return `There has already been a ${surname} family in the village`;
    borne.add(surname);
  }
  return null;
}

export function answerSettlers(state: GameState, accept: boolean): string | null {
  const c = state.settlers;
  if (!c) return 'Nobody is asking to settle';
  const clash = accept ? surnameClash(state, [c]) : null;
  if (clash) return clash;
  state.settlers = undefined;
  // Answered: the same name drawn again is a new invitation, not this one's.
  if (state.regional) delete state.regional.courted;
  const free = state.buildings.some((b) => b.kind === 'house' && b.done && b.familyId === undefined);
  if (accept && !free) return 'The empty house has been taken';
  if (accept) welcomeFamily(state, c);
  else addLog(state, 'people', `The ${c.surname} family moved on.`);
  return null;
}

export function chooseNewcomers(state: GameState, picks: number[]): string | null {
  const offer = state.festival.offer;
  if (!offer) return 'No families are asking to join';
  if (picks.length > offer.picks) return `You can only welcome ${offer.picks} ${offer.picks === 1 ? 'family' : 'families'}`;
  if (new Set(picks).size !== picks.length) return 'You cannot welcome the same family twice';
  if (picks.some((i) => !Number.isInteger(i) || !offer.candidates[i])) return 'There is no such family in the offer';
  const clash = surnameClash(state, picks.map((i) => offer.candidates[i]));
  if (clash) return clash;
  for (const i of picks) welcomeFamily(state, offer.candidates[i]);
  state.festival.offer = undefined;
  return null;
}
