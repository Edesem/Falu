import { births, courtship, deaths, sexOf, weddings } from './life';
import { holdFestival } from './festival';
import { createInitialState, type GameState, type Villager } from './state';
import { advanceDay } from './tick';

const person = (s: GameState, name: string) => s.villagers.find((v) => v.name === name)!;
const fam = (s: GameState, surname: string) => s.families.find((f) => f.surname === surname)!;
const always = () => 0;
const never = () => 0.999;

function addVillager(s: GameState, surname: string, name: string, age: number, sex: 'f' | 'm'): Villager {
  const v: Villager = { id: s.nextId++, familyId: fam(s, surname).id, name, age, job: 'idle', skills: {}, sex };
  s.villagers.push(v);
  return v;
}

describe('who is who', () => {
  it('tells women and men apart by name when no sex is stored', () => {
    const s = createInitialState();
    expect(sexOf(person(s, 'Erzsébet'))).toBe('f');
    expect(sexOf(person(s, 'István'))).toBe('m');
  });

  it('the founding couples start out married to each other', () => {
    const s = createInitialState();
    expect(person(s, 'István').spouseId).toBe(person(s, 'Erzsébet').id);
    expect(person(s, 'Erzsébet').spouseId).toBe(person(s, 'István').id);
    expect(person(s, 'Anna').spouseId).toBeUndefined();
  });
});

describe('courtship at the winter spinning evenings', () => {
  it('pairs an unmarried young woman and man from different families', () => {
    const s = createInitialState();
    const ilona = addVillager(s, 'Pădurariu', 'Ilona', 19, 'f');
    const peter = person(s, 'Péter'); // Ács, 19
    courtship(s, always);
    expect(ilona.betrothedId).toBe(peter.id);
    expect(peter.betrothedId).toBe(ilona.id);
    expect(s.log.at(-1)!.text).toMatch(/courting/);
  });

  it('never pairs within one family, children, or the already married', () => {
    const s = createInitialState();
    addVillager(s, 'Ács', 'Ilona', 19, 'f'); // Péter's own family
    addVillager(s, 'Szántó', 'Júlia', 12, 'f'); // too young
    courtship(s, always);
    expect(s.villagers.some((v) => v.betrothedId !== undefined)).toBe(false);
  });

  it('does nothing when luck says no', () => {
    const s = createInitialState();
    addVillager(s, 'Pădurariu', 'Ilona', 19, 'f');
    courtship(s, never);
    expect(s.villagers.some((v) => v.betrothedId !== undefined)).toBe(false);
  });
});

describe('weddings in spring', () => {
  it('the bride moves into the groom’s family and both are married', () => {
    const s = createInitialState();
    const ilona = addVillager(s, 'Pădurariu', 'Ilona', 19, 'f');
    const peter = person(s, 'Péter');
    courtship(s, always);
    weddings(s);
    expect(ilona.familyId).toBe(fam(s, 'Ács').id);
    expect(ilona.spouseId).toBe(peter.id);
    expect(peter.spouseId).toBe(ilona.id);
    expect(ilona.betrothedId).toBeUndefined();
    expect(s.log.at(-1)).toMatchObject({ chronicle: true });
    expect(s.log.at(-1)!.text).toMatch(/married/);
  });
});

describe('births', () => {
  it('a married woman of the right age may have a baby in her family', () => {
    const s = createInitialState();
    const before = s.villagers.length;
    births(s, always);
    const babies = s.villagers.filter((v) => v.age === 0);
    expect(s.villagers.length).toBeGreaterThan(before);
    expect(babies.some((b) => b.familyId === fam(s, 'Szántó').id)).toBe(true);
    expect(s.log.some((e) => e.chronicle && /born/.test(e.text))).toBe(true);
  });

  it('nobody is born when luck says no', () => {
    const s = createInitialState();
    const before = s.villagers.length;
    births(s, never);
    expect(s.villagers.length).toBe(before);
  });

  it('women past the age for children have none', () => {
    const s = createInitialState();
    for (const v of s.villagers) if (sexOf(v) === 'f') v.age = 50;
    const before = s.villagers.length;
    births(s, always);
    expect(s.villagers.length).toBe(before);
  });
});

describe('old age', () => {
  it('elders may pass away; adults do not', () => {
    const s = createInitialState();
    deaths(s, always);
    expect(s.villagers.some((v) => v.name === 'Anna')).toBe(false); // 66
    expect(s.villagers.some((v) => v.name === 'Gheorghe')).toBe(false); // 63
    expect(s.villagers.some((v) => v.name === 'István')).toBe(true);
    expect(s.log.some((e) => e.chronicle && /Anna.*passed away/.test(e.text))).toBe(true);
  });

  it('a widow or widower is no longer married', () => {
    const s = createInitialState();
    const istvan = person(s, 'István');
    istvan.age = 90;
    deaths(s, always);
    expect(person(s, 'Erzsébet').spouseId).toBeUndefined();
  });

  it('when the last of a family dies, the family line ends and the house stands empty', () => {
    const s = createInitialState();
    const f = fam(s, 'Pădurariu');
    for (const v of s.villagers) if (v.familyId === f.id) v.age = 80;
    deaths(s, always);
    expect(f.leftOnDay).toBe(s.day);
    expect(s.buildings.find((b) => b.kind === 'house' && b.familyId === f.id)).toBeUndefined();
    expect(s.log.some((e) => /line has ended/.test(e.text))).toBe(true);
  });

  it('nobody dies when luck says no', () => {
    const s = createInitialState();
    const before = s.villagers.length;
    deaths(s, never);
    expect(s.villagers.length).toBe(before);
  });
});

describe('life over the years', () => {
  it('in a well-fed village, children are born and the old pass on over ten years', () => {
    const s = createInitialState(7);
    s.settings.cozy = true;
    const elders = s.villagers.filter((v) => v.age >= 60).map((v) => v.id);
    for (let d = 0; d < 120 * 10; d++) {
      s.resources.food = 400;
      s.resources.wood = 400;
      advanceDay(s);
      s.summary = undefined;
      s.festival.offer = undefined;
    }
    expect(s.log.some((e) => /born/.test(e.text))).toBe(true);
    expect(elders.some((id) => !s.villagers.find((v) => v.id === id))).toBe(true);
  });

  it('newcomer families arrive as a married couple of a woman and a man', () => {
    const s = createInitialState(3);
    s.festival.feast = 200;
    s.resources.food = 400;
    s.villagers.find((v) => v.job === 'farmer')!.job = 'musician';
    s.buildings.push({ id: 999, kind: 'green', x: 0, y: 0, w: 2, h: 2, progress: 10, required: 10, done: true });
    holdFestival(s);
    for (const c of s.festival.offer!.candidates) {
      const [a, b] = c.members;
      expect(new Set([a.sex, b.sex])).toEqual(new Set(['f', 'm']));
    }
  });
});
