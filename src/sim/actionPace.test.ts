import balance from './balance.json';
import { DAYLIGHT_SECONDS_PER_DAY, walkUnitsPerSecond } from './orders';
import { createFullVillage } from './state';
import { blowLands } from '../view/personPose';

// The pace the player sees, in real seconds: everything is about 1.5 times as quick as it first was.
describe('the pace of what villagers do', () => {
  const O = balance.orders;
  const houseSeconds = balance.buildings.house.buildPoints / O.buildPointsPerSecond;

  it('plays a day in under 3 minutes', () => {
    expect(balance.secondsPerDay).toBe(160);
  });
  it('gathers each thing but stone in two thirds of the old time', () => {
    const { tree, bush, sheep } = O.gather;
    expect(tree.secondsPerUnit).toBeCloseTo(2.5 / 1.5, 1);
    expect(bush.secondsPerUnit).toBeCloseTo(1.5 / 1.5, 1);
    expect(sheep.secondsPerUnit).toBeCloseTo(2 / 1.5, 1);
  });
  it('breaks stone far slower than it chops, so a village does not clear its map in a year', () => {
    for (const g of [O.gather.stone, O.gather.outcrop]) expect(g.secondsPerUnit).toBe(12);
  });
  it('raises a house with one pair of hands in about 100 seconds', () => {
    expect(houseSeconds).toBeCloseTo(150 / 1.5, 0);
  });
  it('paves a metre of path in two thirds of a second', () => {
    expect(balance.paths.secondsPerSection).toBeCloseTo(1 / 1.5, 1);
  });
  it('walks about 2.5 units a second', () => {
    expect(walkUnitsPerSecond({ ...createFullVillage(6), day: 0 })).toBeCloseTo(460 / (DAYLIGHT_SECONDS_PER_DAY), 5);
    expect(walkUnitsPerSecond({ ...createFullVillage(6), day: 0 })).toBeGreaterThan(2.4);
  });
  it.each([
    ['chop', 1.9],
    ['hoe', 2.2],
    ['hammer', 1.1],
    ['reap', 1.8],
    ['pick', 1.2],
    ['craft', (2 * Math.PI) / 3.1],
  ] as const)('swings at %s half again as often', (activity, oldSeconds) => {
    let blows = 0;
    for (let t = 0; t < 60; t += 0.05) if (blowLands(activity, t, t + 0.05, 0)) blows++;
    expect(blows / (60 / oldSeconds)).toBeCloseTo(1.5, 1);
  });
});
