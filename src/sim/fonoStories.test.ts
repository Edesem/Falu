import { addBuilding } from './building';
import balance from './balance.json';
import stories from './fonoStories.json';
import { winterEvening } from './fono';
import { firstEveningStory, fonoSummary, metAtFonoStory } from './fonoStories';
import { createFullVillage, type GameState, type Villager } from './state';
import { startSeason } from './seasons';
import { heatAndFeed } from './winter';

const WINTER = 3 * balance.daysPerSeason;

function village(seed: number, withFono = true): GameState {
  const s = createFullVillage(seed);
  s.day = WINTER;
  s.resources.wood = 500;
  s.resources.food = 500;
  if (withFono) addBuilding(s, 'spinningHouse', { x: 30, y: 30, rot: 0 }, { done: true });
  for (const v of s.villagers) v.job = 'idle';
  return s;
}

function evening(s: GameState): void {
  heatAndFeed(s);
  winterEvening(s);
  s.day += 1;
}

const chronicle = (s: GameState) => s.log.filter((e) => e.chronicle).map((e) => e.text);

function allStrings(x: unknown): string[] {
  if (typeof x === 'string') return [x];
  if (Array.isArray(x)) return x.flatMap(allStrings);
  if (x && typeof x === 'object') return Object.values(x).flatMap(allStrings);
  return [];
}

describe('story wording and the game dice', () => {
  it('never draws from the game random stream, so wording cannot change what happens', () => {
    const s = village(1);
    const [a, b] = s.villagers.filter((v) => v.age >= 15);
    const before = s.rngSeed;
    firstEveningStory(s, [a, b]);
    metAtFonoStory(s, a, b);
    fonoSummary(s);
    expect(s.rngSeed).toBe(before);
  });

  it('does not claim a teller when the opening line names none', () => {
    for (let seed = 1; seed <= 30; seed++) {
      const s = village(seed);
      const told = firstEveningStory(s, s.villagers.filter((v) => v.age >= 15))!;
      const named = s.villagers.some((v) => told.includes(v.name) && v.id === s.fono.tellerId);
      expect(s.fono.tellerId !== undefined).toBe(named);
    }
  }, 30_000);
});

describe('the summary and the chronicle agree', () => {
  it('the spring summary tells the same tale and song as the first evening', () => {
    for (let seed = 1; seed <= 20; seed++) {
      const s = village(seed);
      const told = firstEveningStory(s, s.villagers.filter((v) => v.age >= 15))!;
      s.fono = { ...s.fono, warm: true, evenings: 30, attendance: 90, youngAttendance: 0, metThere: [] };
      const summary = fonoSummary(s)!;
      expect(s.fono.tale && s.fono.song).toBeTruthy();
      expect(told.includes(s.fono.tale!) || told.includes(s.fono.song!)).toBe(true);
      expect(summary).toContain(s.fono.song!);
      if (s.fono.tellerId !== undefined) expect(summary).toContain(s.fono.tale!);
    }
  }, 30_000);
});

describe('fonó story data', () => {
  it('has tales and songs for every culture', () => {
    for (const c of ['hungarian', 'romanian', 'saxon', 'roma']) {
      expect(stories.tales[c as keyof typeof stories.tales].length).toBeGreaterThan(0);
      expect(stories.songs[c as keyof typeof stories.songs].length).toBeGreaterThan(0);
    }
  });

  it('holds templates only, with no written dialogue', () => {
    const texts = allStrings(stories);
    expect(texts.length).toBeGreaterThan(10);
    for (const t of texts) expect(t).not.toMatch(/["“”«»]/);
  });
});

describe('fonó stories in the chronicle', () => {
  it('tell of the first evening of the winter once, in the chronicle', () => {
    const s = village(1);
    evening(s);
    const first = chronicle(s).filter((t) => /fonó/i.test(t));
    expect(first).toHaveLength(1);
    evening(s);
    evening(s);
    expect(chronicle(s).filter((t) => /for the winter/i.test(t))).toHaveLength(1);
  });

  it('tell nothing without a fonó, or when it is cold', () => {
    const none = village(1, false);
    evening(none);
    expect(chronicle(none).filter((t) => /fonó/i.test(t))).toHaveLength(0);
    const cold = village(1);
    cold.resources.wood = 0;
    evening(cold);
    expect(chronicle(cold).filter((t) => /fonó/i.test(t))).toHaveLength(0);
  });

  it('name a couple who met there, once, in place of the plain courting line', () => {
    let seen = false;
    for (let seed = 1; seed <= 30 && !seen; seed++) {
      const s = village(seed);
      const girl: Villager = { id: s.nextId++, familyId: s.families[0].id, name: 'Ilona', age: 19, job: 'idle', skills: {}, sex: 'f' };
      s.villagers.push(girl);
      for (let d = 0; d < balance.daysPerSeason && girl.betrothedId === undefined; d++) evening(s);
      if (girl.betrothedId === undefined) continue;
      seen = true;
      const man = s.villagers.find((v) => v.id === girl.betrothedId)!;
      const told = chronicle(s).filter((t) => t.includes('Ilona') && t.includes(man.name));
      expect(told).toHaveLength(1);
      expect(s.log.filter((e) => e.text.includes('are courting after the spinning evenings') && e.text.includes('Ilona'))).toHaveLength(0);
    }
    expect(seen).toBe(true);
  });

  it('are the same for the same seed', () => {
    const run = () => {
      const s = village(7);
      for (let d = 0; d < 10; d++) evening(s);
      return s.log.map((e) => e.text);
    };
    expect(run()).toEqual(run());
  });
});

describe('fonó in the season summary', () => {
  it('names the teller of the first evening, who really went, and not an elder who stayed away', () => {
    const s = village(1);
    const elder = s.villagers.find((v) => v.age >= 15)!;
    elder.age = 90;
    elder.job = 'woodcutter'; // busy through the winter...
    elder.spouseId = 9999; // ...and married, so no young single either
    evening(s);
    for (let d = 1; d < balance.daysPerSeason; d++) evening(s);
    s.day = balance.daysPerSeason * 4;
    startSeason(s);
    const first = chronicle(s).find((t) => /for the winter/i.test(t))!;
    expect(first).not.toContain(elder.name);
    expect(s.summary!.fono).not.toContain(elder.name);
  });

  // One case per seed, so no single test comes near the 5 s timeout under load.
  it.each(Array.from({ length: 30 }, (_, i) => i + 1))('every spring summary sentence starts with a capital, whichever lines are picked (seed %i)', (seed) => {
    for (const tellerId of [undefined, -1]) {
      const s = village(seed);
      s.day = WINTER + balance.daysPerSeason - 1;
      s.fono = { warm: true, evenings: 30, attendance: 90, youngAttendance: 0, metThere: [1, 2], tellerId };
      const text = fonoSummary(s)!;
      expect(text).not.toMatch(/(^|[.!?] )[a-zß-ÿ]/);
    }
  });

  it('gives whole numbers for the average, and works for a single regular', () => {
    const s = village(1);
    s.fono = { warm: true, evenings: 30, attendance: 30, youngAttendance: 0, metThere: [] };
    s.day = balance.daysPerSeason * 4;
    startSeason(s);
    expect(s.summary!.fono).toMatch(/\b1 came on an average night/);
    expect(s.summary!.fono).not.toMatch(/\.\d/);
  });


  it('spring tells how the winter evenings went', () => {
    const s = village(1);
    for (let d = 0; d < balance.daysPerSeason; d++) evening(s);
    s.day = balance.daysPerSeason * 4; // spring
    startSeason(s);
    expect(s.summary!.fono).toMatch(new RegExp(`${balance.daysPerSeason}`));
    expect(s.summary!.fono).toMatch(/fonó/);
  });

  it('is left out when there was no fonó', () => {
    const s = village(1, false);
    for (let d = 0; d < balance.daysPerSeason; d++) evening(s);
    s.day = balance.daysPerSeason * 4;
    startSeason(s);
    expect(s.summary!.fono).toBeUndefined();
  });
});
