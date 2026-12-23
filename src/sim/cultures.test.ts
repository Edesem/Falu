import { applyCommand } from './commands';
import { markPlot, addBuilding, applyBuilderWork, plotHousePose } from './building';
import { activePerks, cultureMix, effectiveBuildingCost } from './cultures';
import { welcomeFamily } from './festival';
import { createFullVillage, type Culture, type GameState } from './state';
import { advanceDay } from './tick';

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
  it('needs 60% of villagers to share one culture', () => {
    const s = createFullVillage();
    expect(applyCommand(s, { type: 'claimIdentity', culture: 'hungarian' })).toMatch(/60%/);
    addFamily(s, 'hungarian', 'Halász', 4);
    expect(applyCommand(s, { type: 'claimIdentity', culture: 'hungarian' })).toBeNull();
    expect(s.identity).toBe('hungarian');
  });
});

describe('Saxon perks', () => {
  it('2+ Saxon families make building 15% cheaper and stop food spoiling', () => {
    const s = createFullVillage();
    addFamily(s, 'saxon', 'Weber', 2);
    expect(activePerks(s).saxonBuild).toBe(0);
    addFamily(s, 'saxon', 'Fischer', 2);
    expect(activePerks(s).saxonBuild).toBeCloseTo(0.15);
    expect(effectiveBuildingCost(s, 'storehouse')).toEqual({ wood: 128, clay: 34 });
    for (const v of s.villagers) v.job = 'idle';
    s.resources.food = 400;
    advanceDay(s);
    expect(s.lastDay!.spoiled).toBe(0);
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
