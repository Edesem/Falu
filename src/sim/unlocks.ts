import balance from './balance.json';
import { addLog, type GameState, type Resource } from './state';
import type { BuildingKind } from './map';

/** What can be locked: a building, or drawing paths. */
export type Unlockable = BuildingKind | 'street';

export interface UnlockRule {
  building: Unlockable;
  /** Lifetime amounts gathered by hand. */
  gathered?: Partial<Record<Resource, number>>;
  /** Buildings finished since the game began. */
  built?: Partial<Record<BuildingKind, number>>;
}

export const RULES = balance.unlocks as UnlockRule[];

/** What each unlockable is called in the village's own words. */
export const UNLOCK_NAMES: Record<Unlockable, string> = {
  house: 'house',
  field: 'field',
  woodcutterHut: 'woodcutter’s hut',
  reedBed: 'reed bed',
  clayPit: 'clay pit',
  storehouse: 'storehouse',
  green: 'village green',
  quarry: 'stone quarry',
  gatherersHut: 'gatherer’s hut',
  spinningHouse: 'spinning house',
  street: 'paths',
};

const rulesFor = (what: Unlockable) => RULES.find((r) => r.building === what);

/** Whether the village may build this: anything without a rule is open from the start. */
export function isUnlocked(state: Pick<GameState, 'unlocked'>, what: Unlockable): boolean {
  return !rulesFor(what) || state.unlocked.includes(what);
}

export interface Progress {
  text: string;
  have: number;
  need: number;
}

const GATHER_VERB: Partial<Record<Resource, (n: number) => string>> = {
  wood: (n) => `Chop ${n} wood`,
  stone: (n) => `Gather ${n} stone`,
  food: (n) => `Pick ${n} berries`,
};

/** What the rule asks for and how far the village has got, one entry per requirement. */
export function ruleProgress(state: GameState, rule: Omit<UnlockRule, 'building'>): Progress[] {
  const out: Progress[] = [];
  for (const [r, need] of Object.entries(rule.gathered ?? {}) as [Resource, number][]) {
    out.push({ text: (GATHER_VERB[r] ?? ((n: number) => `Gather ${n} ${r}`))(need), have: Math.floor(state.gathered[r] ?? 0), need });
  }
  for (const [kind, need] of Object.entries(rule.built ?? {}) as [BuildingKind, number][]) {
    const what = kind === 'house' ? (need === 1 ? 'a new house' : `${need} new houses`) : `${need} ${UNLOCK_NAMES[kind]}`;
    out.push({ text: `Build ${what}`, have: Math.min(need, state.built[kind] ?? 0), need });
  }
  return out;
}

const met = (state: GameState, rule: UnlockRule) => ruleProgress(state, rule).every((p) => p.have >= p.need);

/** The notice for a locked building, or null when it may be built. */
export function lockProblem(state: GameState, what: Unlockable): string | null {
  if (isUnlocked(state, what)) return null;
  const rule = rulesFor(what)!;
  const how = ruleProgress(state, rule)
    .map((p) => p.text.charAt(0).toLowerCase() + p.text.slice(1))
    .join(' and ');
  const name = UNLOCK_NAMES[what];
  const subject = what === 'street' ? 'Paths are' : `The ${name} is`;
  return `${subject} locked: ${how}${rule.gathered ? ' by hand' : ''} to learn it`;
}

/** Unlocks whatever the village has now earned; returns the newly unlocked, and tells the chronicle. */
export function checkUnlocks(state: GameState): Unlockable[] {
  const fresh: Unlockable[] = [];
  for (const rule of RULES) {
    if (state.unlocked.includes(rule.building) || !met(state, rule)) continue;
    state.unlocked.push(rule.building);
    fresh.push(rule.building);
    addLog(state, unlockSentence([rule.building]), true);
  }
  return fresh;
}

/** "The village has learned to draw new paths and build a storehouse." */
export function unlockSentence(list: Unlockable[]): string {
  const streets = list.includes('street');
  const things = list.filter((b) => b !== 'street').map((b) => `a ${UNLOCK_NAMES[b]}`);
  const parts = [streets ? 'draw new paths' : '', things.length ? `build ${things.join(' and ')}` : ''].filter(Boolean);
  return `The village has learned to ${parts.join(' and ')}.`;
}

/** Counts a finished building and unlocks what that earns. */
export function noteBuilt(state: GameState, kind: BuildingKind): void {
  state.built[kind] = (state.built[kind] ?? 0) + 1;
  checkUnlocks(state);
}

/** Unlocks every rule at once (for tests and debugging). */
export function unlockAll(state: GameState): void {
  state.unlocked = RULES.map((r) => r.building);
}

/** Unlocks everything that is already standing in the village. */
export function unlockPresent(state: GameState): void {
  for (const rule of RULES) {
    if (rule.building !== 'street' && state.buildings.some((b) => b.kind === rule.building) && !state.unlocked.includes(rule.building)) {
      state.unlocked.push(rule.building);
    }
  }
}
