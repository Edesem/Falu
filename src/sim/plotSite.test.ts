import balance from './balance.json';
import { plotHousePose, placementProblem } from './building';
import { applyCommand } from './commands';
import { buildPointsPerSecond } from './jobs';
import { WORK_DAY, stepWork } from './orders';
import { findSite, openSites, plotSiteAt, plotUnbuilt } from './sites';
import { createFullVillage, type GameState, type Villager } from './state';
import { unlockAll } from './unlocks';
import { WITH_LAKE } from './testing/lakeGame';

function village(): GameState {
  const s = createFullVillage(1, 'T', WITH_LAKE);
  unlockAll(s);
  s.resources.wood = 100;
  for (const v of s.villagers) v.job = 'idle';
  return s;
}

function newPlot(s: GameState) {
  expect(applyCommand(s, { type: 'markPlot', x: 24.5, y: 14.5 })).toBeNull();
  return s.plots[s.plots.length - 1];
}

const adults = (s: GameState): Villager[] => s.villagers.filter((v) => v.age >= 20);

/** Seconds of work, from dawn, until the plot is built (walking there counts). */
function secondsToBuild(builders: number): number {
  const s = village();
  const plot = newPlot(s);
  for (const v of adults(s).slice(0, builders)) v.job = 'builder';
  const perDay = (balance.secondsPerDay - balance.nightSeconds) / balance.nightStartsAt;
  for (let t = 0.5; t < WORK_DAY.leaveWork * perDay; t += 0.5) {
    stepWork(s, t / perDay);
    if (!plotUnbuilt(plot)) return t;
  }
  return Infinity;
}

describe('a house plot has to be built', () => {
  it('costs wood and starts as an unbuilt site', () => {
    const s = village();
    const plot = newPlot(s);
    expect(s.resources.wood).toBe(100 - balance.placement.plot.cost.wood);
    expect(balance.placement.plot.cost.wood).toBe(5);
    expect(plotUnbuilt(plot)).toBe(true);
    expect(openSites(s).map((x) => x.id)).toEqual([plot.id]);
  });

  it('is refused without the wood, and nothing is marked', () => {
    const s = village();
    s.resources.wood = 4;
    const before = s.plots.length;
    expect(applyCommand(s, { type: 'markPlot', x: 24.5, y: 14.5 })).toBe('Not enough materials');
    expect(s.plots.length).toBe(before);
    expect(s.resources.wood).toBe(4);
  });

  it('takes one villager about ten seconds of work, and two half that', () => {
    expect(balance.placement.plot.buildPoints / balance.orders.buildPointsPerSecond).toBe(10);
    /** The work a second of building adds with this many builders. */
    const perSecond = (builders: number) => {
      const s = village();
      for (const v of adults(s).slice(0, builders)) Object.assign(v, { job: 'builder', skills: {} });
      return buildPointsPerSecond(s);
    };
    expect(perSecond(2) / perSecond(1)).toBeCloseTo(2, 1);
    expect(secondsToBuild(2)).toBeLessThan(secondsToBuild(1));
  });

  it('can be built by a villager sent to it', () => {
    const s = village();
    const plot = newPlot(s);
    const v = adults(s)[0];
    expect(applyCommand(s, { type: 'orderVillager', villagerId: v.id, target: { type: 'building', id: plot.id } })).toBeNull();
    stepWork(s, WORK_DAY.leaveWork - 0.01);
    expect(plotUnbuilt(plot)).toBe(false);
    expect(findSite(s, plot.id)).toBe(plot);
    expect(v.task).toBeUndefined();
  });

  it('takes no house until it is built', () => {
    const s = village();
    const plot = newPlot(s);
    const pose = plotHousePose(plot, 'house');
    expect(placementProblem(s, 'house', pose)).toBe('The plot has to be built first');
    for (const v of adults(s)) v.job = 'builder';
    stepWork(s, WORK_DAY.leaveWork - 0.01);
    expect(placementProblem(s, 'house', pose)).toBeNull();
  });

  it('gives the wood back and frees its builder when removed before it is built', () => {
    const s = village();
    const plot = newPlot(s);
    const v = adults(s)[0];
    applyCommand(s, { type: 'orderVillager', villagerId: v.id, target: { type: 'building', id: plot.id } });
    expect(applyCommand(s, { type: 'removePlot', plotId: plot.id })).toBeNull();
    expect(s.resources.wood).toBe(95 + Math.floor(5 * balance.placement.cancelRefund));
    expect(v.task).toBeUndefined();
  });

  it('is found under a point only while unbuilt', () => {
    const s = village();
    const plot = newPlot(s);
    expect(plotSiteAt(s, plot.x, plot.y)?.id).toBe(plot.id);
    delete plot.required;
    expect(plotSiteAt(s, plot.x, plot.y)).toBeUndefined();
  });
});
