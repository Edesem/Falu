import { hoursOn } from './dayHours';
import { walkUnitsPerDay } from './orders';
import balance from './balance.json';
import { addBuilding } from './building';
import { applyCommand } from './commands';
import { festivalById, festivalProblems, festivalScore, holdFestival, festivalName, canHold } from './festival';
import { carolRoute, carolling, festivalGathering, villagerPosition } from './positions';
import { createFullVillage, type GameState, type Villager } from './state';

const D = balance.daysPerSeason;
const CAROL_DAY = 3 * D + festivalById('carolling').day - 1;

function singer(s: GameState, id: number, age = 20): Villager {
  const v: Villager = { id, familyId: s.families[0].id, name: `Singer ${id}`, age, job: 'idle', skills: {}, sex: 'f' };
  s.villagers.push(v);
  return v;
}

function carolDay(): GameState {
  const s = createFullVillage();
  s.day = CAROL_DAY;
  addBuilding(s, 'spinningHouse', { x: 18, y: 14, rot: 0 }, { done: true });
  s.fono.warm = true;
  singer(s, 9001);
  singer(s, 9002);
  s.resources.food = 100;
  applyCommand(s, { type: 'setFeast', amount: 20 });
  return s;
}

describe('Christmas carolling', () => {
  it('is a winter festival in the data, named per culture, any village may hold it', () => {
    const def = festivalById('carolling');
    expect(def.season).toBe('winter');
    expect(def.names.hungarian).toBe('kántálás');
    expect(def.names.romanian).toBe('colindat');
    expect(def.cultures).toBeUndefined();
    expect(def.minFamilies).toBe(1);
    expect(def.newcomers.every((n) => n === 0)).toBe(true);
    expect(def.choices!.length).toBeGreaterThanOrEqual(2);
    expect(canHold(createFullVillage(), def)).toBe(true);
  });

  it('asks for food, singers and a warm fonó', () => {
    const s = createFullVillage();
    s.day = CAROL_DAY;
    s.villagers.forEach((v) => (v.age = 40));
    s.villagers.forEach((v) => (v.spouseId = v.id));
    expect(festivalProblems(s, 'carolling')).toEqual(
      expect.arrayContaining(['Set food aside for the feast', 'Find at least two young singers', 'Warm the spinning house']),
    );
    expect(festivalProblems(carolDay(), 'carolling')).toEqual([]);
  });

  it('a cold fonó cancels it', () => {
    const s = carolDay();
    s.fono.warm = false;
    expect(festivalProblems(s, 'carolling')).toEqual(['Warm the spinning house']);
  });

  it('scores singers, food, warmth and houses visited', () => {
    const s = carolDay();
    const score = festivalScore(s, 'carolling');
    expect(score.feast).toBeGreaterThan(0);
    expect(score.music).toBeGreaterThan(0); // the singers
    expect(score.warmth).toBeGreaterThan(0);
    expect(score.houses).toBeGreaterThan(0);
    expect(score.total).toBe(Math.round(score.feast + score.music + score.houses + score.warmth + score.decor));
    const more = carolDay();
    singer(more, 9003);
    expect(festivalScore(more, 'carolling').music).toBeGreaterThan(score.music);
  });

  it('walks the round by the streets as they are now, not as they were when it was first asked about', () => {
    const s = carolDay();
    holdFestival(s, 'carolling');
    const streets = s.map.paths;
    const at = [0.2, 0.5, 0.8].map((f) => hoursOn(s.day).gatherAt + f * (hoursOn(s.day).partAt - hoursOn(s.day).gatherAt));
    const walk = (w: GameState) => at.map((f) => villagerPosition(w, w.villagers.find((v) => v.id === 9001)!, f));
    s.map.paths = [];
    walk(s);
    s.map.paths = streets;
    expect(walk(s)).toEqual(walk(structuredClone(s)));
  });

  it('pays Renown and logs it in the culture of the singers', () => {
    const s = carolDay();
    s.renown = 0;
    holdFestival(s, 'carolling');
    expect(s.festival.result?.held).toBe(true);
    expect(s.festival.result?.id).toBe('carolling');
    expect(s.renown).toBeGreaterThan(0);
    expect(s.festival.offer).toBeUndefined();
    expect(s.log.some((l) => /carol|colind|kánt/i.test(l.text))).toBe(true);
  });

  it('a mixed village tells of both versions in its chronicle', () => {
    const s = carolDay();
    s.families[0].culture = 'hungarian';
    s.families.push({ ...s.families[0], id: 777, culture: 'romanian', surname: 'Popa' });
    singer(s, 9010).familyId = 777;
    singer(s, 9011).familyId = 777;
    holdFestival(s, 'carolling');
    const text = s.log.map((l) => l.text).join('\n');
    expect(text).toMatch(/kántál/i);
    expect(text).toMatch(/colind/i);
    expect(festivalName(s, festivalById('carolling'))).toMatch(/kántálás|colindat/);
  });

  it('singers do not bunch up, and nobody carries a lantern when there is no round', () => {
    const s = carolDay();
    holdFestival(s, 'carolling');
    const a = villagerPosition(s, s.villagers.find((x) => x.id === 9001)!, 0.85);
    const b = villagerPosition(s, s.villagers.find((x) => x.id === 9002)!, 0.85);
    expect(Math.hypot(a[0] - b[0], a[1] - b[1])).toBeGreaterThan(0.2);
    s.buildings = s.buildings.filter((x) => x.kind !== 'spinningHouse' && x.kind !== 'house');
    expect(carolling(s, s.villagers.find((x) => x.id === 9001)!, 0.85)).toBe(false);
  });

  it('the carollers walk from the fonó to every occupied house in the evening, the rest do not gather at the green', () => {
    const s = carolDay();
    addBuilding(s, 'green', { x: 21, y: 16, rot: 0 }, { done: true });
    holdFestival(s, 'carolling');
    const v = s.villagers.find((x) => x.id === 9001)!;
    const other = s.villagers.find((x) => x.age >= 17 && x.id !== 9001 && x.id !== 9002)!;
    expect(festivalGathering(s, other)).toBe(false);
    expect(carolling(s, v, 0.85)).toBe(true);
    expect(carolling(s, { ...other, id: 424242 }, 0.85)).toBe(false);
    const route = carolRoute(s);
    expect(route.length).toBeGreaterThan(1);
    const at = villagerPosition(s, v, 0.85);
    const near = route.some((p) => Math.hypot(p[0] - at[0], p[1] - at[1]) < 40);
    expect(near).toBe(true);
    const a = villagerPosition(s, v, 0.81);
    const b = villagerPosition(s, v, 0.9);
    expect(Math.hypot(a[0] - b[0], a[1] - b[1])).toBeGreaterThan(0.1); // they move on
  });

  it('the carollers walk their round at the winter walking pace, however many houses there are, and go home from where they got to', () => {
    const s = carolDay();
    s.nodes = [];
    for (let i = 0; i < 8; i++) addBuilding(s, 'house', { x: 30 + i * 4, y: 30, rot: 0 }, { done: true, familyId: s.families[0].id });
    holdFestival(s, 'carolling');
    const v = s.villagers.find((x) => x.id === 9001)!;
    const step = 0.0005;
    let at = villagerPosition(s, v, 0.85);
    for (let f = 0.85 + step; f < 0.9995; f += step) {
      const next = villagerPosition(s, v, f);
      // Half a unit of slack: a singer's step aside changes when a building is in the way.
      expect(Math.hypot(next[0] - at[0], next[1] - at[1]), `at ${f}`).toBeLessThan(walkUnitsPerDay(s) * step + 0.5);
      at = next;
    }
    const [a, b] = [0.87, 0.92].map((f) => villagerPosition(s, v, f));
    expect(Math.hypot(a[0] - b[0], a[1] - b[1])).toBeLessThan(walkUnitsPerDay(s) * 0.05 + 1);
  });

  it('a singer who works far off comes to the round at a walking pace, and joins it late', () => {
    const s = carolDay();
    s.nodes = [];
    const v = s.villagers.find((x) => x.id === 9001)!;
    v.job = 'woodcutter';
    const hut = addBuilding(s, 'woodcutterHut', { x: 48, y: 14, rot: 0 }, { done: true });
    holdFestival(s, 'carolling');
    const { leaveWork, gatherAt } = hoursOn(s.day);
    const dusk = leaveWork - 0.001;
    const from = villagerPosition(s, v, dusk);
    expect(Math.hypot(from[0] - hut.x, from[1] - hut.y)).toBeLessThan(4);
    const step = 0.0005;
    let at = from;
    for (let f = dusk + step; f < 0.9995; f += step) {
      const next = villagerPosition(s, v, f);
      expect(Math.hypot(next[0] - at[0], next[1] - at[1]), `at ${f}`).toBeLessThan(walkUnitsPerDay(s) * step * 1.05 + (f > gatherAt + 0.01 ? 0.5 : 0));
      at = next;
    }
  });
});
