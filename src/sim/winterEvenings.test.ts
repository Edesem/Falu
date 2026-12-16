import { addBuilding } from './building';
import balance from './balance.json';
import { fonoAttendees, winterCourtshipChance, winterEvening } from './fono';
import { dailyProduction } from './jobs';
import { courtship } from './life';
import { createFullVillage, type GameState, type Villager } from './state';
import { advanceDay } from './tick';
import { startSeason } from './seasons';
import { heatAndFeed } from './winter';

const WINTER = 3 * balance.daysPerSeason;
const person = (s: GameState, name: string) => s.villagers.find((v) => v.name === name)!;

function village(seed: number, withFono: boolean): GameState {
  const s = createFullVillage(seed);
  s.day = WINTER;
  s.resources.wood = 500;
  s.resources.food = 500;
  if (withFono) addBuilding(s, 'spinningHouse', { x: 30, y: 30, rot: 0 }, { done: true });
  return s;
}

function addGirl(s: GameState, age = 19): Villager {
  const fam = s.families.find((f) => f.surname === 'Pădurariu')!;
  const v: Villager = { id: s.nextId++, familyId: fam.id, name: 'Ilona', age, job: 'idle', skills: {}, sex: 'f' };
  s.villagers.push(v);
  return v;
}

describe('who goes to the fonó', () => {
  it('idle grown-ups and people whose winter work is nil go; children and the working do not', () => {
    const s = village(1, true);
    const people = s.villagers.filter((v) => v.age >= balance.comingOfAgeYears);
    for (const v of s.villagers) v.job = 'idle';
    people[0].job = 'farmer';
    people[1].job = 'woodcutter';
    people[2].job = 'spinner';
    const child = s.villagers.find((v) => v.age < balance.comingOfAgeYears)!;
    const going = fonoAttendees(s);
    expect(going).toContain(people[0]);
    expect(going).toContain(people[2]);
    expect(going).not.toContain(people[1]);
    expect(going).not.toContain(child);
  });
});

describe('winter evenings', () => {
  it('count the evening and who came, young and old, when the fonó is warm', () => {
    const s = village(1, true);
    addGirl(s);
    for (const v of s.villagers) v.job = 'idle';
    heatAndFeed(s);
    winterEvening(s);
    expect(s.fono.evenings).toBe(1);
    expect(s.fono.attendance).toBe(fonoAttendees(s).length);
    expect(s.fono.youngAttendance).toBeGreaterThanOrEqual(1);
  });

  it('are not held with no fonó at all; a cold fonó counts the evening with no one there', () => {
    const none = village(1, false);
    heatAndFeed(none);
    winterEvening(none);
    expect(none.fono.evenings).toBe(0);
    // A cold fonó still has its evening on the books, but nobody comes: that pulls the average down.
    const cold = village(1, true);
    cold.resources.wood = 0;
    heatAndFeed(cold);
    winterEvening(cold);
    expect(cold.fono.evenings).toBe(1);
    expect(cold.fono.attendance).toBe(0);
  });

  it('start afresh when winter begins', () => {
    const s = village(1, true);
    s.fono = { warm: true, evenings: 5, attendance: 20, youngAttendance: 6, metThere: [3] };
    startSeason(s); // runs once the day counter has rolled over into winter
    expect(s.fono).toMatchObject({ evenings: 0, attendance: 0, youngAttendance: 0, metThere: [], warm: true });
  });

  it('are part of every winter day', () => {
    const s = village(1, true);
    advanceDay(s);
    expect(s.fono.evenings).toBe(1);
    const summer = village(1, true);
    summer.day = 40;
    advanceDay(summer);
    expect(summer.fono.evenings).toBe(0);
  });

  it('courtship over a seeded winter is far commoner with a fonó than without', () => {
    let withFono = 0;
    let without = 0;
    for (let seed = 1; seed <= 30; seed++) {
      for (const has of [true, false]) {
        const s = village(seed, has);
        const girl = addGirl(s);
        for (let d = 0; d < balance.daysPerSeason; d++) {
          heatAndFeed(s);
          winterEvening(s);
          s.day += 1;
        }
        if (girl.betrothedId !== undefined) {
          if (has) withFono++;
          else without++;
        }
      }
    }
    expect(without).toBeGreaterThan(0); // still possible with no fonó
    expect(withFono).toBeGreaterThan(without * 2);
  }, 30000);

  it('couples already courting no longer count as young singles', () => {
    const s = village(1, true);
    const girl = addGirl(s);
    for (const v of s.villagers) v.job = 'idle';
    heatAndFeed(s);
    winterEvening(s);
    const before = s.fono.youngAttendance;
    girl.betrothedId = s.villagers.find((v) => v !== girl && v.age >= 17 && v.age <= 40 && v.spouseId === undefined)?.id ?? -1;
    s.fono.youngAttendance = 0;
    winterEvening(s);
    expect(s.fono.youngAttendance).toBeLessThan(before);
  });

  it('more young people at a warm fonó raise the chance of courting, up to a limit', () => {
    const s = village(1, true);
    heatAndFeed(s);
    const few = winterCourtshipChance(s, 1);
    const many = winterCourtshipChance(s, 4);
    expect(many).toBeGreaterThan(few);
    expect(winterCourtshipChance(s, 100)).toBeLessThanOrEqual(1);
    expect(winterCourtshipChance(s, 100)).toBeCloseTo(winterCourtshipChance(s, 1000));
    expect(few).toBeGreaterThan(winterCourtshipChance(village(1, false), 1));
  });

  it('remember which couples met there', () => {
    let found = false;
    for (let seed = 1; seed <= 20 && !found; seed++) {
      const s = village(seed, true);
      const girl = addGirl(s);
      for (let d = 0; d < balance.daysPerSeason && girl.betrothedId === undefined; d++) {
        heatAndFeed(s);
        winterEvening(s);
        s.day += 1;
      }
      if (girl.betrothedId === undefined) continue;
      found = true;
      expect(s.fono.metThere).toContain(girl.id);
      expect(s.fono.metThere).toContain(girl.betrothedId);
    }
    expect(found).toBe(true);
  });

  it('young singles go in the evening even if they work by day, so a warm fonó never shrinks the pool', () => {
    const s = village(1, true);
    const girl = addGirl(s);
    girl.job = 'woodcutter';
    expect(fonoAttendees(s)).toContain(girl);
    const old = village(1, true);
    const wife = old.villagers.find((v) => v.spouseId !== undefined && v.age >= 17)!;
    wife.job = 'woodcutter';
    expect(fonoAttendees(old)).not.toContain(wife);
  });

  it('only attendees are ever recorded as having met there', () => {
    for (let seed = 1; seed <= 10; seed++) {
      const s = village(seed, true);
      addGirl(s);
      for (let d = 0; d < balance.daysPerSeason; d++) {
        heatAndFeed(s);
        winterEvening(s);
        s.day += 1;
      }
      const going = new Set(fonoAttendees(s).map((v) => v.id));
      for (const id of s.fono.metThere) expect(going.has(id)).toBe(true);
    }
  });

  it('keep the old courtship chance by default for direct calls', () => {
    const s = village(1, true);
    const girl = addGirl(s);
    courtship(s, () => 0.4);
    expect(girl.betrothedId).toBeDefined(); // 0.4 < courtshipChance 0.5
  });
});

describe('winter crafts', () => {
  const spinnerVillage = (withFono: boolean) => {
    const s = village(1, withFono);
    for (const v of s.villagers) v.job = 'idle';
    person(s, 'Ion').job = 'spinner';
    if (!withFono) addBuilding(s, 'spinningHouse', { x: 30, y: 30, rot: 0 }, { done: true });
    return s;
  };

  it('a warm fonó lifts the winter output of crafts', () => {
    const warm = spinnerVillage(true);
    expect(dailyProduction(warm).cloth).toBeCloseTo(1 + balance.fono.craftBoost, 5); // Ion's family trade is woodcutting
  });

  it('does not lift other jobs', () => {
    const s = spinnerVillage(true);
    const ion = person(s, 'Ion');
    ion.job = 'woodcutter';
    s.buildings.push({ id: 990, kind: 'woodcutterHut', x: 10, y: 10, w: 1, h: 1, rot: 0, done: true } as never);
    const wood = dailyProduction(s).wood ?? 0;
    const plain = village(1, false);
    for (const v of plain.villagers) v.job = 'idle';
    person(plain, 'Ion').job = 'woodcutter';
    plain.buildings.push({ id: 990, kind: 'woodcutterHut', x: 10, y: 10, w: 1, h: 1, rot: 0, done: true } as never);
    expect(wood).toBeCloseTo(dailyProduction(plain).wood ?? 0);
  });
});
