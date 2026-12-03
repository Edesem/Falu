import balance from './balance.json';
import start from './start.json';

export const RESOURCES = ['food', 'wood', 'reed', 'clay', 'coins', 'cloth'] as const;
export type Resource = (typeof RESOURCES)[number];
export type Resources = Record<Resource, number>;

export type Culture = 'hungarian' | 'romanian' | 'roma' | 'saxon';
export type AgeGroup = 'child' | 'adult' | 'elder';

export const JOBS = [
  'farmer', 'fisher', 'woodcutter', 'reedCutter', 'clayDigger', 'builder', 'spinner', 'musician', 'smith', 'idle',
] as const;
export type Job = (typeof JOBS)[number];
export type WorkJob = Exclude<Job, 'idle'>;

export interface Family {
  id: number;
  surname: string;
  culture: Culture;
  trade: WorkJob[];
  color: string;
  /** The family's know-how in its trade (0..maxSkill); passed on to children. */
  tradeSkill: number;
}

export interface Villager {
  id: number;
  familyId: number;
  name: string;
  age: number;
  job: Job;
  skills: Partial<Record<WorkJob, number>>;
}

export interface GameState {
  day: number;
  resources: Resources;
  families: Family[];
  villagers: Villager[];
  nextId: number;
}

export function ageGroupOf(v: { age: number }): AgeGroup {
  if (v.age < balance.comingOfAgeYears) return 'child';
  if (v.age >= balance.elderFromYears) return 'elder';
  return 'adult';
}

export function createInitialState(): GameState {
  const state: GameState = {
    day: 0,
    resources: { ...start.resources },
    families: [],
    villagers: [],
    nextId: 1,
  };
  for (const f of start.families) {
    const family: Family = {
      id: state.nextId++,
      surname: f.surname,
      culture: f.culture as Culture,
      trade: [...f.trade] as WorkJob[],
      color: f.color,
      tradeSkill: balance.work.foundingTradeSkill,
    };
    state.families.push(family);
    for (const m of f.members) {
      state.villagers.push({
        id: state.nextId++,
        familyId: family.id,
        name: m.name,
        age: m.age,
        job: m.job as Job,
        skills: Object.fromEntries(family.trade.map((t) => [t, family.tradeSkill])),
      });
    }
  }
  return state;
}

export function familyOf(state: GameState, v: Villager): Family {
  const f = state.families.find((x) => x.id === v.familyId);
  if (!f) throw new Error(`Villager ${v.id} has no family ${v.familyId}`);
  return f;
}
