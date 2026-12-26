import balance from './balance.json';
import { buildingCost } from './building';
import texts from './cultureTexts.json';
import { calendar } from './festivalCalendar';
import type { BuildingKind, HouseOptions } from './map';
import { STYLE_NAMES, styleOf, type HungarianStyle } from './regionalStyles';
import { activeFamilies, addLog, familyOf, type Culture, type GameState, type Resources, type WorkJob } from './state';

const C = balance.cultures;
export const CULTURES: Culture[] = ['hungarian', 'romanian', 'roma', 'saxon'];

export function cultureMix(state: GameState): Record<Culture, number> {
  const mix = { hungarian: 0, romanian: 0, roma: 0, saxon: 0 };
  for (const v of state.villagers) mix[familyOf(state, v).culture] += 1;
  const n = state.villagers.length || 1;
  for (const c of CULTURES) mix[c] /= n;
  return mix;
}

/** The churches that stand for each culture; the Roma keep the faith of their neighbours, so any church is theirs. */
const CHURCHES = C.identityChurches as Record<Culture, BuildingKind[]>;

const CHURCH_NEEDS: Record<Culture, string> = {
  hungarian: 'A Hungarian church (Reformed, Roman Catholic or Unitarian)',
  romanian: 'A Romanian church (Orthodox or Greek Catholic)',
  saxon: 'A Lutheran church',
  roma: 'A church of any faith',
};

const PEOPLE: Record<Culture, string> = { hungarian: 'Hungarian', romanian: 'Romanian', roma: 'Roma', saxon: 'Saxon' };

/** Whether a festival of this id belongs to the culture's calendar: one that names no culture belongs to all. */
function onCalendar(id: string, culture: Culture): boolean {
  const def = calendar.find((f) => f.id === id);
  return !!def && (!def.cultures || def.cultures.includes(culture));
}

/** Each Hungarian style's share of all villagers. */
export function styleMix(state: GameState): Partial<Record<HungarianStyle, number>> {
  const mix: Partial<Record<HungarianStyle, number>> = {};
  for (const v of state.villagers) {
    const style = styleOf(state, familyOf(state, v));
    if (style) mix[style] = (mix[style] ?? 0) + 1 / state.villagers.length;
  }
  return mix;
}

const CRAFTS = C.village.crafts as Record<string, Partial<Record<WorkJob, number>>>;

/** How much more a job brings in by the village's claimed identity: a Hungarian style's signature craft, or the Romanian ones. */
export function craftBonus(state: GameState, job: WorkJob): number {
  const path = state.identity === 'romanian' ? 'romanian' : state.identity === 'hungarian' ? state.identityStyle : undefined;
  return (path && CRAFTS[path]?.[job]) || 1;
}

/** A village of no one identity where at least two peoples are well represented: it trades well with all and draws all. */
export function isMixedVillage(state: GameState): boolean {
  const mix = cultureMix(state);
  return !state.identity && CULTURES.filter((c) => mix[c] >= C.village.mixedShare - 1e-9).length >= 2;
}

export interface IdentityNeed {
  id: 'people' | 'church' | 'festival';
  text: string;
  met: boolean;
}

/** What claiming this identity asks for, and which of it the village has; with a `style`, the share is of that style. */
export function identityNeeds(state: GameState, culture: Culture, style?: HungarianStyle): IdentityNeed[] {
  const share = style ? (styleMix(state)[style] ?? 0) : cultureMix(state)[culture];
  const people = style ? `${STYLE_NAMES[style]} ${PEOPLE[culture]}` : PEOPLE[culture];
  return [
    { id: 'people', text: `${Math.round(C.identityShare * 100)}% of the people are ${people}`, met: share >= C.identityShare - 1e-9 },
    { id: 'church', text: CHURCH_NEEDS[culture], met: state.buildings.some((b) => b.done && CHURCHES[culture].includes(b.kind)) },
    { id: 'festival', text: 'A festival on their calendar held', met: (state.festival.history ?? []).some((h) => h.held && onCalendar(h.id, culture)) },
  ];
}

export function canClaim(state: GameState, culture: Culture, style?: HungarianStyle): boolean {
  return identityNeeds(state, culture, style).every((n) => n.met);
}

export function claimIdentity(state: GameState, culture: Culture, style?: HungarianStyle): string | null {
  if (style && culture !== 'hungarian') return 'Only a Hungarian identity has regional styles';
  const missing = identityNeeds(state, culture, style).filter((n) => !n.met);
  if (missing.length) return `Not yet. Still needed: ${missing.map((n) => n.text).join('; ')}`;
  state.identity = culture;
  state.identityStyle = style;
  return null;
}

export interface Perks {
  saxonFamilies: number;
  /** How much of the Saxon perks the village has: 0, part (one family) or 1 (two or more, or a Saxon village). */
  saxonShare: number;
  /** Fraction off building costs (Saxon neighbourhood help). */
  saxonBuild: number;
  /** Part of the food that still spoils: 0 with the Saxon church store, 1 without. */
  spoilageFactor: number;
  /** A Roma clay digger makes bricks: houses need less clay. */
  romaBricks: boolean;
  /** How much more each set-aside feast food scores with a Roma musician (0 without one; a second adds nothing). */
  romaFeast: number;
}

/** The Roma musicians at their work in the village. */
export function romaMusicians(state: GameState): GameState['villagers'] {
  return state.villagers.filter((v) => v.job === 'musician' && state.families.find((f) => f.id === v.familyId)?.culture === 'roma');
}

const saxonFamilies = (state: GameState): number => activeFamilies(state).filter((f) => f.culture === 'saxon').length;

/**
 * How much of the Saxon perks (cheaper building, the church store, recovery) the village has. Full with 2+ Saxon
 * families or in a Saxon village. Cheap enough to ask for every worker.
 */
function saxonShare(state: GameState, saxons = saxonFamilies(state)): number {
  if (state.identity === 'saxon' || saxons >= C.saxonFamiliesForPerks) return 1;
  return saxons > 0 ? C.partialPerk : 0;
}

export function activePerks(state: GameState): Perks {
  const saxons = saxonFamilies(state);
  const share = saxonShare(state, saxons);
  return {
    saxonFamilies: saxons,
    saxonShare: share,
    saxonBuild: share * C.saxonBuildDiscount,
    spoilageFactor: 1 - share,
    romaBricks: state.villagers.some((v) => v.job === 'clayDigger' && familyOf(state, v).culture === 'roma'),
    romaFeast: romaMusicians(state).length > 0 ? C.romaFeastBonus : 0,
  };
}

/** How much faster everyone works while a Saxon village recovers from a hard winter. */
export function recoveryBonus(state: GameState): number {
  if (state.day >= (state.recoveryUntilDay ?? 0)) return 0;
  return saxonShare(state) * C.saxonRecoveryBonus;
}

/** At the start of spring: a winter with enough cold or hungry days opens the recovery, which lasts through spring. */
export function startRecovery(state: GameState): void {
  if ((state.hardWinterDays ?? 0) >= C.hardWinterDays) {
    state.recoveryUntilDay = state.day + balance.daysPerSeason;
    if (recoveryBonus(state) > 0) addLog(state, 'people', texts.saxon.recovery);
  }
  state.hardWinterDays = 0;
}

/**
 * How much dearer the next house is in a village this size. A new house brings new hands, so at one price a big village
 * would double itself every few days; each house past the first few asks a little more, up to a limit.
 */
export function houseGrowthFactor(state: Pick<GameState, 'buildings'>): number {
  const G = balance.house.growth;
  // A house being moved stands twice for a while: the old one does not count.
  const houses = state.buildings.filter((b) => b.kind === 'house' && b.takeDown === undefined).length;
  return Math.min(G.max, 1 + Math.max(0, houses - G.freeHouses) * G.perHouse);
}

/** What a building costs this village: its plain price, a house's growth with the village, and the cultures' perks. */
export function effectiveBuildingCost(state: GameState, kind: BuildingKind, house?: HouseOptions): Partial<Resources> {
  const cost = buildingCost(kind, house);
  if (kind === 'house') {
    const factor = houseGrowthFactor(state);
    for (const r of Object.keys(cost) as (keyof Resources)[]) cost[r] = Math.round(cost[r]! * factor);
  }
  const perks = activePerks(state);
  if (kind === 'house' && perks.romaBricks && cost.clay) cost.clay = Math.round(cost.clay * (1 - C.romaBrickClayDiscount));
  return perkedCost(state, cost);
}

/** A price less what the cultures' perks take off every building. */
export function perkedCost(state: GameState, cost: Partial<Resources>): Partial<Resources> {
  const { saxonBuild } = activePerks(state);
  if (saxonBuild) {
    for (const r of Object.keys(cost) as (keyof Resources)[]) cost[r] = Math.round(cost[r]! * (1 - saxonBuild));
  }
  return cost;
}

/** How much faster a site goes up: Roma brickmakers speed up houses. */
export function buildSpeedFor(state: GameState, kind: BuildingKind): number {
  return kind === 'house' && activePerks(state).romaBricks ? 1 + C.romaBrickBuildBonus : 1;
}
