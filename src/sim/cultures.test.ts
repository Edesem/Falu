import balance from './balance.json';
import { applyCommand } from './commands';
import { markPlot, addBuilding, applyBuilderWork, plotHousePose, storageCap } from './building';
import { activePerks, cultureMix, effectiveBuildingCost, recoveryBonus } from './cultures';
import { FESTIVALS, resetFestivalCalendar, setFestivalCalendar, welcomeFamily } from './festival';
import type { BuildingKind } from './map';
import { addFinishedChurch, addHeldFestival } from './testing/identity';
import { createFullVillage, type Culture, type GameState } from './state';
import { advanceDay } from './tick';
import { workerOutputMultiplier } from './jobs';
import { startSeason } from './seasons';
import { familyMood, updateHardship } from './winter';

function addFamily(s: GameState, culture: Culture, surname: string, size = 3) {
  return welcomeFamily(s, {
    surname,
    culture,
    trade: ['farmer'],
    tradeSkill: 0.1,
    color: '#000',
    members: Array.from({ length: size }, (_, i) => ({ name: `M${i}`, age: 30 })),
  });
}

describe('culture mix', () => {
  it('counts villagers by their family’s culture', () => {
    const s = createFullVillage();
    const mix = cultureMix(s);
    expect(mix.hungarian).toBeCloseTo(8 / 14);
    expect(mix.romanian).toBeCloseTo(3 / 14);
    expect(mix.roma).toBeCloseTo(3 / 14);
    expect(mix.saxon).toBe(0);
  });
});

describe('identity claim', () => {
  const claim = (s: GameState, culture: Culture = 'hungarian') => applyCommand(s, { type: 'claimIdentity', culture });
  /** A village where the share is met, with no church and no festival yet. */
  function hungarianVillage(): GameState {
    const s = createFullVillage();
    addFamily(s, 'hungarian', 'Halász', 4);
    return s;
  }

  it('needs 60% of villagers to share one culture', () => {
    const s = createFullVillage();
    addFinishedChurch(s, 'reformedChurch');
    addHeldFestival(s);
    expect(claim(s)).toMatch(/60%/);
    addFamily(s, 'hungarian', 'Halász', 4);
    expect(claim(s)).toBeNull();
    expect(s.identity).toBe('hungarian');
  });

  it('needs a finished church of that culture', () => {
    const s = hungarianVillage();
    addHeldFestival(s);
    expect(claim(s)).toMatch(/church/);
    addFinishedChurch(s, 'orthodoxChurch');
    expect(claim(s)).toMatch(/church/);
    addFinishedChurch(s, 'unitarianChurch');
    s.buildings[s.buildings.length - 1].done = false;
    expect(claim(s)).toMatch(/church/);
    s.buildings[s.buildings.length - 1].done = true;
    expect(claim(s)).toBeNull();
  });

  it('needs a festival that was held, from that culture’s calendar', () => {
    const s = hungarianVillage();
    addFinishedChurch(s, 'catholicChurch');
    expect(claim(s)).toMatch(/festival/);
    s.festival.history = [{ id: 'harvest', day: 1, held: false, score: 0 }];
    expect(claim(s)).toMatch(/festival/);
    addHeldFestival(s, 'orthodoxEaster');
    expect(claim(s)).toMatch(/festival/);
    addHeldFestival(s, 'easter');
    expect(claim(s)).toBeNull();
  });

  it('counts a festival of the calendar in use, not only of the data file', () => {
    const s = hungarianVillage();
    addFinishedChurch(s, 'catholicChurch');
    const harvest = FESTIVALS.find((f) => f.id === 'harvest')!;
    setFestivalCalendar([{ ...harvest, id: 'vintageDance', cultures: ['hungarian'] }]);
    onTestFinished(resetFestivalCalendar);
    addHeldFestival(s, 'vintageDance');
    expect(claim(s)).toBeNull();
  });

  it.each<[Culture, BuildingKind]>([
    ['hungarian', 'reformedChurch'],
    ['romanian', 'greekCatholicChurch'],
    ['romanian', 'orthodoxChurch'],
    ['saxon', 'lutheranChurch'],
    ['roma', 'orthodoxChurch'],
    ['roma', 'catholicChurch'],
  ])('a %s village can claim with a %s', (culture, church) => {
    const s = createFullVillage();
    for (const f of s.families) f.culture = culture;
    addFinishedChurch(s, church);
    addHeldFestival(s);
    expect(claim(s, culture)).toBeNull();
  });

  it('keeps an identity already claimed when the church is gone', () => {
    const s = hungarianVillage();
    s.identity = 'hungarian';
    advanceDay(s);
    expect(s.identity).toBe('hungarian');
  });
});

describe('Saxon perks', () => {
  it('2+ Saxon families make building 15% cheaper and stop food spoiling', () => {
    const s = createFullVillage();
    expect(activePerks(s).saxonBuild).toBe(0);
    addFamily(s, 'saxon', 'Weber', 2);
    addFamily(s, 'saxon', 'Fischer', 2);
    expect(activePerks(s).saxonBuild).toBeCloseTo(0.15);
    expect(effectiveBuildingCost(s, 'storehouse')).toEqual({ wood: 128, clay: 34 });
    for (const v of s.villagers) v.job = 'idle';
    s.resources.food = 400;
    advanceDay(s);
    expect(s.lastDay!.spoiled).toBe(0);
  });
});

describe('partial perks in mixed villages', () => {
  it('one Saxon family gives half of each Saxon perk, without the settling-in worry', () => {
    const s = createFullVillage();
    addFamily(s, 'saxon', 'Weber', 2);
    expect(activePerks(s).saxonBuild).toBeCloseTo(0.075);
    expect(activePerks(s).spoilageFactor).toBeCloseTo(0.5);
    expect(effectiveBuildingCost(s, 'storehouse')).toEqual({ wood: 139, clay: 37 });
    s.day = 3;
    const newcomer = addFamily(s, 'romanian', 'Olaru', 2);
    expect(familyMood(s, newcomer).reasons).not.toContain('still settling in');
  });

  it('a Saxon village has the full perks', () => {
    const s = createFullVillage();
    addFamily(s, 'saxon', 'Weber', 2);
    s.identity = 'saxon';
    expect(activePerks(s).saxonBuild).toBeCloseTo(0.15);
    expect(activePerks(s).spoilageFactor).toBe(0);
  });
});

describe('Saxon recovery after a bad winter', () => {
  const winterStart = 3 * balance.daysPerSeason;
  const spring = 4 * balance.daysPerSeason;

  function coldWinter(coldDays: number, saxons = 2) {
    const s = createFullVillage();
    for (const name of ['Weber', 'Fischer'].slice(0, saxons)) addFamily(s, 'saxon', name, 2);
    s.day = winterStart;
    for (let i = 0; i < coldDays; i++) {
      s.families[0].cold = true;
      updateHardship(s);
    }
    s.families[0].cold = false;
    s.families[0].hardshipDays = 0;
    s.day = spring;
    startSeason(s);
    return s;
  }

  it('a Saxon village works faster through the spring after a hard winter', () => {
    const hard = coldWinter(balance.cultures.hardWinterDays);
    const mild = coldWinter(balance.cultures.hardWinterDays - 1);
    const worker = (s: GameState) => workerOutputMultiplier(s, s.villagers.find((v) => v.job === 'farmer')!);
    expect(worker(hard) / worker(mild)).toBeCloseTo(1 + balance.cultures.saxonRecoveryBonus);
    hard.day = spring + balance.daysPerSeason;
    mild.day = spring + balance.daysPerSeason;
    expect(worker(hard)).toBeCloseTo(worker(mild));
  });

  it('half as much with one Saxon family, nothing with none', () => {
    expect(recoveryBonus(coldWinter(5, 1))).toBeCloseTo(balance.cultures.saxonRecoveryBonus / 2);
    expect(recoveryBonus(coldWinter(5, 0))).toBe(0);
  });

  it('forgets one winter before the next', () => {
    const s = coldWinter(5);
    s.day = 2 * spring;
    startSeason(s);
    expect(recoveryBonus(s)).toBe(0);
  });
});

describe('newcomers and their fields', () => {
  it('a family brings food from its own field, but a Roma family has none', () => {
    const s = createFullVillage();
    const before = s.resources.food;
    addFamily(s, 'roma', 'Lakatos');
    expect(s.resources.food).toBe(before);
    addFamily(s, 'romanian', 'Olaru');
    expect(s.resources.food).toBe(before + balance.cultures.newcomerFieldFood);
  });
});

describe('field food and full stores', () => {
  it('brings no more than the stores have room for', () => {
    const s = createFullVillage();
    s.resources.food = storageCap(s) - 10;
    addFamily(s, 'romanian', 'Olaru');
    expect(s.resources.food).toBe(storageCap(s));
    s.resources.food = storageCap(s) + 5;
    addFamily(s, 'romanian', 'Pescaru');
    expect(s.resources.food).toBe(storageCap(s) + 5);
  });
});

describe('Roma perks', () => {
  it('a Roma clay digger makes bricks: houses need 30% less clay', () => {
    const s = createFullVillage();
    expect(effectiveBuildingCost(s, 'house').clay).toBe(40);
    s.villagers.find((v) => v.name === 'Gyula')!.job = 'clayDigger';
    expect(effectiveBuildingCost(s, 'house').clay).toBe(28);
  });

  it('a Roma clay digger makes houses go up faster, but not other buildings', () => {
    const progressOf = (kind: 'house' | 'storehouse', brickmaker: boolean) => {
      const s = createFullVillage();
      if (brickmaker) s.villagers.find((v) => v.name === 'Gyula')!.job = 'clayDigger';
      const site = addBuilding(s, kind, { x: 26.5, y: 12.5, rot: 0 });
      applyBuilderWork(s, 10);
      return site.progress;
    };
    expect(progressOf('house', true)).toBeGreaterThan(progressOf('house', false));
    expect(progressOf('storehouse', true)).toBe(progressOf('storehouse', false));
  });

  it('placing a house uses the cheaper cost', () => {
    const s = createFullVillage();
    s.villagers.find((v) => v.name === 'Gyula')!.job = 'clayDigger';
    Object.assign(s.resources, { wood: 200, reed: 40, clay: 30, stone: 30 });
    expect(markPlot(s, 26.5, 12.5)).toBeNull(); // a plot already built
    const pose = plotHousePose(s.plots[s.plots.length - 1], 'house');
    expect(applyCommand(s, { type: 'placeBuilding', kind: 'house', x: pose.x, y: pose.y, rot: pose.rot })).toBeNull();
    expect(s.resources.clay).toBe(30 - 28);
  });
});

describe('the recovery bonus', () => {
  it('reads the Saxon share without going through the villagers', () => {
    const s = createFullVillage();
    addFamily(s, 'saxon', 'Schuster');
    s.recoveryUntilDay = s.day + 1;
    Object.defineProperty(s, 'villagers', {
      get: () => {
        throw new Error('scanned the villagers');
      },
    });
    expect(recoveryBonus(s)).toBeCloseTo(balance.cultures.saxonRecoveryBonus / 2);
  });
});
