import balance from './balance.json';
import families from './families.json';
import { capitalise } from './calendar';
import { familyName, fullName, nameOfSex, sexOf } from './names';
import { nextRandom } from './rng';
import { joinFamilyTrade } from './jobs';
import { activeFamilies, addLog, ageGroupOf, familyOf, type GameState, type Villager, generationOf } from './state';

const L = balance.life;
type Rand = () => number;

/** How many people a family's finished houses hold. */
export function houseRoom(state: GameState, familyId: number): number {
  return state.buildings
    .filter((b) => b.kind === 'house' && b.done && b.familyId === familyId)
    .reduce((sum, b) => sum + balance.house.capacity[b.house?.size ?? 'small'], 0);
}

/**
 * Free places in each family's houses, counting promised brides as already moved:
 * one place less in the groom's family, one more in the bride's.
 */
function roomByFamily(state: GameState): Map<number, number> {
  const room = new Map<number, number>();
  const take = (familyId: number, n: number) => room.set(familyId, (room.get(familyId) ?? houseRoom(state, familyId)) - n);
  for (const v of state.villagers) take(v.familyId, 1);
  for (const w of state.villagers) {
    const groom = find(state, w.betrothedId);
    if (sexOf(w) === 'f' && groom && groom.familyId !== w.familyId) {
      take(groom.familyId, 1);
      take(w.familyId, -1);
    }
  }
  return room;
}

/** The family someone was born into: brides keep it when they marry out. */
function birthFamily(v: Villager): number {
  return v.bornInto ?? v.familyId;
}

/** Families whose blood someone carries: their own birth family and their mother's. */
function kinLines(v: Villager): number[] {
  return v.lineage ?? [birthFamily(v)];
}

/**
 * The birth families of a baby's four grandparents: the father's family and
 * the mother's, plus each parent's own mother's family.
 */
function grandparentLines(state: GameState, familyId: number, mother: Villager): number[] {
  const father = find(state, mother.spouseId);
  // Slot 0 is the baby's own line and slot 1 its mother's birth family; grandparents follow.
  const lines = [familyId, birthFamily(mother), ...kinLines(mother).slice(0, 2)];
  if (father) lines.push(...kinLines(father).slice(0, 2));
  return lines;
}

/**
 * A baby needs a free place now and after promised brides move: a betrothed daughter's
 * place is not free until her wedding actually happens. `expected` counts babies
 * already counted for the family this call but not yet born.
 */
function hasPlaceForBaby(state: GameState, room: Map<number, number>, familyId: number, expected = 0): boolean {
  const living = state.villagers.filter((v) => v.familyId === familyId).length;
  const freeNow = houseRoom(state, familyId) - living - expected;
  return (room.get(familyId) ?? 0) > 0 && freeNow > 0;
}

/** Babies the village may expect in a season, on average. */
export function expectedBirths(state: GameState): number {
  const room = roomByFamily(state);
  const counted = new Map<number, number>();
  let mothers = 0;
  for (const v of state.villagers) {
    if (sexOf(v) !== 'f' || !inRange(v.age, L.birthAge) || !find(state, v.spouseId)) continue;
    if (!hasPlaceForBaby(state, room, v.familyId, counted.get(v.familyId) ?? 0)) continue;
    room.set(v.familyId, room.get(v.familyId)! - 1); // one baby per free place
    counted.set(v.familyId, (counted.get(v.familyId) ?? 0) + 1);
    mothers++;
  }
  return mothers * L.birthChancePerSeason;
}

function related(a: Villager, b: Villager): boolean {
  const lines = kinLines(a);
  return kinLines(b).some((l) => lines.includes(l));
}

function inRange(age: number, [lo, hi]: number[]): boolean {
  return age >= lo && age <= hi;
}

function find(state: GameState, id: number | undefined): Villager | undefined {
  return id === undefined ? undefined : state.villagers.find((v) => v.id === id);
}

function free(state: GameState, v: Villager): boolean {
  if (v.spouseId !== undefined || v.betrothedId !== undefined || !inRange(v.age, L.marriageAge)) return false;
  return sexOf(v) === 'm' || canLeaveHome(state, v); // men stay in their family when they marry
}

/** A woman may marry out unless it leaves young children behind without her or any grown-up. */
function canLeaveHome(state: GameState, v: Villager): boolean {
  const young = (c: Villager) => c.age < balance.comingOfAgeYears;
  // A mother stays with her young children…
  if (state.villagers.some((c) => c.motherId === v.id && young(c))) return false;
  // …and nobody leaves young children at home with no grown-up.
  const home = state.villagers.filter((c) => c.familyId === v.familyId && c !== v);
  const staying = (c: Villager) => !young(c) && !(c.betrothedId !== undefined && find(state, c.betrothedId)?.familyId !== v.familyId && sexOf(c) === 'f');
  return !home.some(young) || home.some(staying);
}

/** Young people meet at the spinning evenings and some start courting; returns the new couples. A `pool` limits who can meet; a `story` tells each new couple in its own words instead of the plain line. */
export function courtship(state: GameState, rand: Rand = () => nextRandom(state), chance = L.courtshipChance, pool?: ReadonlySet<Villager>, story?: (woman: Villager, man: Villager) => string): [Villager, Villager][] {
  const pairs: [Villager, Villager][] = [];
  const room = roomByFamily(state);
  // With a pool, only people in it can meet (the fonó's attendees); otherwise everyone can.
  const meets = (v: Villager) => !pool || pool.has(v);
  const men = state.villagers.filter((v) => sexOf(v) === 'm' && meets(v));
  for (const woman of state.villagers.filter((v) => sexOf(v) === 'f' && free(state, v) && meets(v))) {
    if (rand() >= chance) continue;
    if (!free(state, woman)) continue; // a sister promised earlier this evening may have changed things
    const man = men
      .filter(
        (v) =>
          free(state, v) &&
          v.familyId !== woman.familyId &&
          !related(v, woman) &&
          (room.get(v.familyId) ?? 0) > 0,
      )
      .sort((a, b) => Math.abs(a.age - woman.age) - Math.abs(b.age - woman.age) || a.id - b.id)[0];
    if (!man) continue;
    woman.betrothedId = man.id;
    man.betrothedId = woman.id;
    woman.betrothedOnDay = man.betrothedOnDay = state.day;
    room.set(man.familyId, room.get(man.familyId)! - 1);
    room.set(woman.familyId, room.get(woman.familyId)! + 1);
    pairs.push([woman, man]);
    if (story) addLog(state, 'love', story(woman, man), { chronicle: true });
    else addLog(state, 'love', `${fullName(state, woman)} and ${fullName(state, man)} are courting after the spinning evenings.`);
  }
  return pairs;
}

/** As a season begins, courting couples marry, and the bride moves into the groom’s family. */
export function weddings(state: GameState): void {
  let waiting = state.villagers.filter((v) => sexOf(v) === 'm' && v.betrothedId !== undefined);
  for (const man of waiting) if (!find(state, man.betrothedId)) man.betrothedId = man.betrothedOnDay = undefined;
  waiting = waiting.filter((m) => m.betrothedId !== undefined);
  // Marry everyone who fits now; a bride moving out frees her place for the next pass.
  for (let married = true; married; ) {
    married = false;
    for (const man of waiting) {
      const woman = find(state, man.betrothedId)!;
      const livingThere = state.villagers.filter((v) => v.familyId === man.familyId).length;
      if (livingThere >= houseRoom(state, man.familyId) || !canLeaveHome(state, woman)) continue;
      marry(state, man, woman);
      married = true;
    }
    waiting = waiting.filter((m) => m.betrothedId !== undefined);
  }
  marryTogether(state, waiting);
  waiting = waiting.filter((m) => m.betrothedId !== undefined);
  // The rest wait for room in his house or for her to be free to leave, but not for ever.
  for (const man of waiting) {
    const woman = find(state, man.betrothedId)!;
    // Counted in season starts, the days weddings are held: people age by the season, so a year's wait would cost them years of their lives.
    const season = (day: number) => Math.floor(day / balance.daysPerSeason);
    if (season(state.day) - season(man.betrothedOnDay ?? state.day) < L.engagementMaxSeasons) continue;
    for (const p of [man, woman]) p.betrothedId = p.betrothedOnDay = undefined;
    addLog(state, 'love', `${fullName(state, woman)} and ${fullName(state, man)} broke off their engagement after waiting too long.`);
  }
}

/**
 * Couples that block each other (full houses whose daughters are promised to each other's sons,
 * in a pair or a longer ring) marry in one step if every house then stays within its room.
 */
function marryTogether(state: GameState, waiting: Villager[]): void {
  let group = waiting.filter((m) => canLeaveHome(state, find(state, m.betrothedId)!));
  for (let changed = true; changed; ) {
    const net = new Map<number, number>();
    const move = (familyId: number, n: number) => net.set(familyId, (net.get(familyId) ?? 0) + n);
    for (const m of group) {
      move(m.familyId, 1);
      move(find(state, m.betrothedId)!.familyId, -1);
    }
    const fits = (m: Villager) => {
      const living = state.villagers.filter((v) => v.familyId === m.familyId).length;
      return living + (net.get(m.familyId) ?? 0) <= houseRoom(state, m.familyId);
    };
    // Drop one couple at a time: a house that fits some of its arrivals should keep them.
    const over = group.map(fits).lastIndexOf(false);
    changed = over >= 0;
    if (changed) group = group.filter((_, i) => i !== over);
  }
  for (const man of group) marry(state, man, find(state, man.betrothedId)!);
}

function marry(state: GameState, man: Villager, woman: Villager): void {
  for (const p of [man, woman]) p.betrothedId = p.betrothedOnDay = undefined;
  const bride = fullName(state, woman);
  const oldFamily = woman.familyId;
  woman.bornInto = birthFamily(woman);
  woman.familyId = man.familyId;
  woman.spouseId = man.id;
  man.spouseId = woman.id;
  delete woman.widowed;
  delete man.widowed;
  // Her coming-of-age wish belonged to her old family's household; an idle bride takes up his family's trade.
  state.decisions = state.decisions.filter((d) => d.villagerId !== woman.id);
  // Away on an errand she only looks idle: the job she held is hers, and a bride who had none joins once she is back.
  const errand = state.events.away.find((a) => a.villagerId === woman.id);
  if (errand) errand.joinTrade = errand.job === 'idle' && !errand.order;
  else if (woman.job === 'idle' && ageGroupOf(woman) === 'adult') joinFamilyTrade(state, woman);
  addLog(state, 'love', `${bride} married ${fullName(state, man)} and joined ${familyName(familyOf(state, man))}.`, { chronicle: true });
  if (!state.villagers.some((x) => x.familyId === oldFamily)) endFamilyLine(state, oldFamily);
}

/** Each season, married women of the right age may have a baby. */
export function births(state: GameState, rand: Rand = () => nextRandom(state)): void {
  const mothers = state.villagers.filter(
    (v) => sexOf(v) === 'f' && inRange(v.age, L.birthAge) && find(state, v.spouseId) !== undefined,
  );
  const room = roomByFamily(state);
  for (const mother of mothers) {
    if (!hasPlaceForBaby(state, room, mother.familyId) || rand() >= L.birthChancePerSeason) continue;
    room.set(mother.familyId, room.get(mother.familyId)! - 1);
    const fam = familyOf(state, mother);
    const sex = rand() < L.girlChance ? 'f' : 'm';
    const father = find(state, mother.spouseId);
    const baby: Villager = {
      id: state.nextId++,
      familyId: fam.id,
      name: nameOfSex(families.givenNames[fam.culture], sex, rand),
      age: 0,
      job: 'idle',
      skills: {},
      sex,
      lineage: grandparentLines(state, fam.id, mother),
      motherId: mother.id,
      generation: Math.max(generationOf(state, mother), father ? generationOf(state, father) : 1) + 1,
    };
    state.villagers.push(baby);
    addLog(state, 'birth', `${fullName(state, baby)} was born to ${fullName(state, mother)}.`, { chronicle: true });
  }
}

/** Chance that someone of this age passes away this season. */
export function deathChance(age: number): number {
  if (age < L.deathFromAge) return 0;
  if (age >= L.maxAge) return 1;
  return L.deathChanceAtStart + (age - L.deathFromAge) * L.deathChanceGrowth;
}

/** As each season begins, some of the old pass away. */
export function deaths(state: GameState, rand: Rand = () => nextRandom(state)): void {
  for (const v of [...state.villagers]) {
    const chance = deathChance(v.age);
    if (chance === 0 || rand() >= chance) continue;
    const fam = familyOf(state, v);
    addLog(state, 'death', `${fullName(state, v)} passed away, aged ${v.age}.`, { chronicle: true });
    const newHomes = homesForOrphans(state, v);
    state.villagers = state.villagers.filter((x) => x !== v);
    state.decisions = state.decisions.filter((d) => d.villagerId !== v.id);
    forgetPartners(state);
    for (const [child, familyId] of newHomes) {
      child.familyId = familyId;
      addLog(state, 'people', `${capitalise(familyName(familyOf(state, child)))} took in young ${child.name}.`, { chronicle: true });
    }
    if (!state.villagers.some((x) => x.familyId === fam.id)) endFamilyLine(state, fam.id);
  }
}

/**
 * When the last grown-up of a family dies, the young children move together to their
 * mother's birth family if she married in and it has room, else to the housed family
 * with the most room. Founding wives have no other birth family on record.
 */
function homesForOrphans(state: GameState, dying: Villager): Map<Villager, number> {
  const homes = new Map<Villager, number>();
  const home = state.villagers.filter((x) => x.familyId === dying.familyId && x !== dying);
  const young = (x: Villager) => x.age < balance.comingOfAgeYears;
  if (young(dying) || !home.length || home.some((x) => !young(x))) return homes;
  const others = activeFamilies(state).filter((f) => f.id !== dying.familyId);
  // With no other family left, the children carry on as the last of the village: no game over.
  if (!others.length) return homes;
  // Siblings stay together: with their mother's birth family if it is still here, else the family with most room.
  const room = roomByFamily(state);
  const motherLines = home.map((c) => {
    const mother = find(state, c.motherId);
    return mother ? birthFamily(mother) : c.lineage?.[1];
  });
  // Prefer a family with a house that fits them all. Children are not left alone: if no
  // house fits, the roomiest one takes them, crowded; if none is housed, the biggest family.
  const housed = others.filter((f) => houseRoom(state, f.id) > 0);
  const fits = housed.filter((f) => (room.get(f.id) ?? 0) >= home.length);
  const size = (id: number) => state.villagers.filter((x) => x.familyId === id).length;
  const target =
    fits.find((f) => motherLines.includes(f.id)) ??
    (housed.length
      ? [...(fits.length ? fits : housed)].sort((a, b) => (room.get(b.id) ?? 0) - (room.get(a.id) ?? 0) || a.id - b.id)[0]
      : [...others].sort((a, b) => size(b.id) - size(a.id) || a.id - b.id)[0]);
  for (const child of home) {
    child.bornInto ??= child.familyId; // they stay kin to their brothers and sisters
    homes.set(child, target.id);
  }
  return homes;
}

/** Clears marriages and courtships with people who are no longer in the village. */
export function forgetPartners(state: GameState): void {
  const here = new Set(state.villagers.map((v) => v.id));
  for (const v of state.villagers) {
    if (v.spouseId !== undefined && !here.has(v.spouseId)) {
      v.spouseId = undefined;
      v.widowed = true;
    }
    if (v.betrothedId !== undefined && !here.has(v.betrothedId)) v.betrothedId = v.betrothedOnDay = undefined;
  }
}

function endFamilyLine(state: GameState, familyId: number): void {
  const fam = activeFamilies(state).find((f) => f.id === familyId);
  if (!fam) return;
  fam.leftOnDay = state.day;
  fam.lineEnded = true;
  fam.waitingSinceDay = undefined;
  const homes = state.buildings.filter((b) => b.familyId === fam.id);
  for (const b of homes) b.familyId = undefined;
  const after = homes.length ? ' Their house stands empty.' : '';
  addLog(state, 'death', `${capitalise(familyName(fam))} line has ended.${after}`, { chronicle: true });
}
