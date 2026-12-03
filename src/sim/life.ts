import balance from './balance.json';
import families from './families.json';
import { capitalise } from './calendar';
import { familyName, fullName, sexOf, WOMEN } from './names';
import { nextRandom } from './rng';
import { activeFamilies, addLog, familyOf, type Culture, type GameState, type Villager } from './state';

const L = balance.life;
type Rand = () => number;

export { sexOf };

/** A family has room for one more if its finished house is not yet full. */
export function familyHasRoom(state: GameState, familyId: number): boolean {
  const house = state.buildings.find((b) => b.kind === 'house' && b.done && b.familyId === familyId);
  if (!house) return false;
  const members = state.villagers.filter((v) => v.familyId === familyId).length;
  return members < balance.house.capacity[house.house?.size ?? 'small'];
}

function inRange(age: number, [lo, hi]: number[]): boolean {
  return age >= lo && age <= hi;
}

function find(state: GameState, id: number | undefined): Villager | undefined {
  return id === undefined ? undefined : state.villagers.find((v) => v.id === id);
}

function free(v: Villager): boolean {
  return v.spouseId === undefined && v.betrothedId === undefined && inRange(v.age, L.marriageAge);
}

/** Winter: young people meet at the spinning evenings and some start courting. */
export function courtship(state: GameState, rand: Rand = () => nextRandom(state)): void {
  for (const woman of state.villagers.filter((v) => sexOf(v) === 'f' && free(v))) {
    if (rand() >= L.courtshipChance) continue;
    const man = state.villagers
      .filter((v) => sexOf(v) === 'm' && free(v) && v.familyId !== woman.familyId && familyHasRoom(state, v.familyId))
      .sort((a, b) => Math.abs(a.age - woman.age) - Math.abs(b.age - woman.age) || a.id - b.id)[0];
    if (!man) continue;
    woman.betrothedId = man.id;
    man.betrothedId = woman.id;
    addLog(state, `${fullName(state, woman)} and ${fullName(state, man)} are courting after the spinning evenings.`);
  }
}

/** Spring: courting couples marry, and the bride moves into the groom’s family. */
export function weddings(state: GameState): void {
  for (const man of state.villagers.filter((v) => sexOf(v) === 'm' && v.betrothedId !== undefined)) {
    const woman = find(state, man.betrothedId);
    man.betrothedId = undefined;
    if (!woman) continue;
    woman.betrothedId = undefined;
    const bride = fullName(state, woman);
    const oldFamily = woman.familyId;
    woman.familyId = man.familyId;
    woman.spouseId = man.id;
    man.spouseId = woman.id;
    addLog(state, `${bride} married ${fullName(state, man)} and joined ${familyName(familyOf(state, man))}.`, true);
    if (!state.villagers.some((x) => x.familyId === oldFamily)) endFamilyLine(state, oldFamily);
  }
}

function babyName(culture: Culture, sex: 'f' | 'm', rand: Rand): string {
  const names = families.givenNames[culture].filter((n) => (WOMEN.has(n) ? 'f' : 'm') === sex);
  return names[Math.floor(rand() * names.length)];
}

/** Each season, married women of the right age may have a baby. */
export function births(state: GameState, rand: Rand = () => nextRandom(state)): void {
  const mothers = state.villagers.filter(
    (v) => sexOf(v) === 'f' && inRange(v.age, L.birthAge) && find(state, v.spouseId) !== undefined,
  );
  for (const mother of mothers) {
    if (!familyHasRoom(state, mother.familyId) || rand() >= L.birthChancePerSeason) continue;
    const fam = familyOf(state, mother);
    const sex = rand() < L.girlChance ? 'f' : 'm';
    const baby: Villager = {
      id: state.nextId++,
      familyId: fam.id,
      name: babyName(fam.culture, sex, rand),
      age: 0,
      job: 'idle',
      skills: {},
      sex,
    };
    state.villagers.push(baby);
    addLog(state, `${fullName(state, baby)} was born to ${fullName(state, mother)}.`, true);
  }
}

/** Chance that someone of this age passes away this year. */
export function deathChance(age: number): number {
  if (age < L.deathFromAge) return 0;
  if (age >= L.maxAge) return 1;
  return L.deathChanceAtStart + (age - L.deathFromAge) * L.deathChanceGrowth;
}

/** Once a year, in spring, some of the old pass away. */
export function deaths(state: GameState, rand: Rand = () => nextRandom(state)): void {
  for (const v of [...state.villagers]) {
    const chance = deathChance(v.age);
    if (chance === 0 || rand() >= chance) continue;
    const fam = familyOf(state, v);
    addLog(state, `${fullName(state, v)} passed away, aged ${v.age}.`, true);
    state.villagers = state.villagers.filter((x) => x !== v);
    forgetPartners(state);
    if (!state.villagers.some((x) => x.familyId === fam.id)) endFamilyLine(state, fam.id);
  }
}

/** Clears marriages and courtships with people who are no longer in the village. */
export function forgetPartners(state: GameState): void {
  const here = new Set(state.villagers.map((v) => v.id));
  for (const v of state.villagers) {
    if (v.spouseId !== undefined && !here.has(v.spouseId)) v.spouseId = undefined;
    if (v.betrothedId !== undefined && !here.has(v.betrothedId)) v.betrothedId = undefined;
  }
}

function endFamilyLine(state: GameState, familyId: number): void {
  const fam = activeFamilies(state).find((f) => f.id === familyId);
  if (!fam) return;
  fam.leftOnDay = state.day;
  fam.waitingSinceDay = undefined;
  for (const b of state.buildings) if (b.familyId === fam.id) b.familyId = undefined;
  addLog(state, `${capitalise(familyName(fam))} line has ended. Their house stands empty.`, true);
}
