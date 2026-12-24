import balance from './balance.json';
import { addBuilding } from './building';
import { calendarOf } from './calendar';
import { hoursOn, leaveWorkOn } from './dayHours';
import { canHold, festivalById, festivalChoices, festivalName, festivalNext, festivalProblems, holdDueFestivals, prepareFestival, unprepareFestival, FESTIVALS } from './festival';
import { festivalMasked } from './positions';
import { GameStore } from './store';
import { createFullVillage, type GameState, type Villager } from './state';

const D = balance.daysPerSeason;
const WINTER = 3 * D;

/** A village on farsang's day, with a green, a fiddler and food set aside. */
function village(): GameState {
  const s = createFullVillage();
  addBuilding(s, 'green', { x: 21, y: 16, rot: 0 }, { done: true });
  s.day = WINTER + festivalById('farsang').day - 1;
  s.villagers.find((v) => v.age >= balance.comingOfAgeYears)!.job = 'musician';
  s.resources.food = 500;
  s.festival.feast = 60;
  return s;
}

const dusk = (s: GameState) => (leaveWorkOn(s.day) + hoursOn(s.day).partAt) / 2;
const dancer = (s: GameState) => s.villagers.find((v) => v.job === 'musician')!;
const onlooker = (s: GameState): Villager => {
  const v = s.villagers.find((x) => x.job !== 'musician')!;
  v.age = 50;
  return v;
};

describe('farsang, the carnival before Lent', () => {
  it('is in the calendar late in winter, after the carolling, and opens at one family', () => {
    const def = festivalById('farsang');
    expect(def.season).toBe('winter');
    expect(def.day).toBeGreaterThan(festivalById('carolling').day);
    expect(calendarOf(village().day).season).toBe('winter');
    expect(def.minFamilies).toBe(1);
    expect(def.checked).toBe(false);
    expect(def.source).toBeTruthy();
    expect(FESTIVALS.filter((d) => d.season === def.season && d.day === def.day)).toHaveLength(1);
  });

  it('is named per culture', () => {
    const def = festivalById('farsang');
    const s = village();
    for (const culture of ['hungarian', 'romanian', 'saxon'] as const) {
      s.families.forEach((f) => (f.culture = culture));
      expect(def.names[culture]).toBeTruthy();
      expect(festivalName(s, def)).toBe(def.names[culture]);
    }
  });

  it('asks for a green, a musician and a feast', () => {
    const s = village();
    expect(festivalProblems(s, 'farsang')).toEqual([]);
    s.festival.feast = 0;
    s.villagers.forEach((v) => (v.job = 'idle'));
    s.buildings = s.buildings.filter((b) => b.kind !== 'green');
    expect(festivalProblems(s, 'farsang')).toHaveLength(3);
  });

  it('is the next festival after the carolling, for a village of one family too', () => {
    const s = village();
    s.day = WINTER + festivalById('carolling').day - 1;
    s.families = s.families.slice(0, 1);
    expect(canHold(s, festivalById('farsang'))).toBe(true);
    expect(festivalNext(s)?.id).toBe('farsang');
  });

  it('a village saved before farsang was in the calendar sees it as the next festival', () => {
    const s = village();
    s.day -= 1;
    s.festival.next = { id: 'easter', day: WINTER + D + festivalById('easter').day - 1 };
    expect(new GameStore(s).state.festival.next?.id).toBe('farsang');
  });

  it('puts masks on everyone who gathers when the masks came from the carver', () => {
    const s = village();
    s.festival.prepared = { farsang: ['workshopMasks'] };
    holdDueFestivals(s);
    expect(festivalMasked(s, onlooker(s), dusk(s))).toBe(true);
  });

  it('takes one set of masks, not both', () => {
    const s = village();
    s.products.carving = 4;
    s.resources.wood = 100;
    s.day -= 1;
    s.festival.next = festivalNext(s);
    for (const [first, second] of [['masks', 'workshopMasks'], ['workshopMasks', 'masks']]) {
      expect(prepareFestival(s, 'farsang', first)).toBeNull();
      expect(prepareFestival(s, 'farsang', second)).toBe('The masks are already made');
      expect(unprepareFestival(s, 'farsang', first)).toBeNull();
    }
  });

  it('offers doughnuts, more fiddlers and carved masks', () => {
    expect(festivalChoices('farsang').map((c) => [c.id, c.part])).toEqual([
      ['doughnuts', 'feast'],
      ['fiddlers', 'music'],
      ['masks', 'decor'],
      ['workshopMasks', 'decor'],
      ['palinka', 'feast'],
    ]);
  });

  it('eats the feast, pays Renown and brings no newcomers', () => {
    const s = village();
    s.festival.feast = 400;
    holdDueFestivals(s);
    expect(s.festival.result).toMatchObject({ id: 'farsang', held: true, tier: 3 });
    expect(s.festival.result!.renown).toBeGreaterThan(0);
    expect(s.resources.food).toBe(100);
    expect(s.festival.offer).toBeUndefined();
  });

  it('puts masks on the dancers in the evening', () => {
    const s = village();
    holdDueFestivals(s);
    expect(festivalMasked(s, dancer(s), dusk(s))).toBe(true);
    expect(festivalMasked(s, onlooker(s), dusk(s))).toBe(false);
    expect(festivalMasked(s, dancer(s), leaveWorkOn(s.day) / 2)).toBe(false);
    expect(festivalMasked(s, dancer(s), 0.999)).toBe(false);
  });

  it('puts masks on everyone who gathers when masks were carved', () => {
    const s = village();
    s.festival.prepared = { farsang: ['masks'] };
    holdDueFestivals(s);
    expect(festivalMasked(s, onlooker(s), dusk(s))).toBe(true);
  });

  it('nobody wears a mask at another festival, or when farsang was not held', () => {
    const s = village();
    s.festival.feast = 0;
    holdDueFestivals(s);
    expect(festivalMasked(s, dancer(s), dusk(s))).toBe(false);
    const summer = village();
    summer.day = D + festivalById('midsummer').day - 1;
    holdDueFestivals(summer);
    expect(festivalMasked(summer, dancer(summer), dusk(summer))).toBe(false);
  });
});
