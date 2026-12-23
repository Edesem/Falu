import balance from './balance.json';
import { applyCommand } from './commands';
import { pathCrossings } from './crossings';
import { addBuilding } from './building';
import { siteStatus } from './siteStatus';
import { activityOf } from '../view/activity';
import { workFocus } from '../view/workFocus';
import { laidSamples, pathSamples } from './paths';
import { villagerPosition } from './positions';
import { WORK_DAY, stepWork } from './orders';
import { deserialize, serialize } from './save';
import { polylineLength, type Pt } from './spline';
import { bareWorld } from './testing/testPose';
import { advanceDay } from './tick';
import { METRES_PER_UNIT } from '../view/scale';

/** Real seconds in a whole day fraction of daylight, at the usual night start. */
const PER_DAY = (balance.secondsPerDay - balance.nightSeconds) / balance.nightStartsAt;

/** A world with one adult per builder, and a straight 20 m path ordered beside them. */
function world(builders: number) {
  const s = bareWorld();
  const adults = s.villagers.filter((v) => v.age >= 16).slice(0, builders);
  for (const v of adults) v.job = 'builder';
  expect(adults).toHaveLength(builders);
  expect(applyCommand(s, { type: 'drawPath', points: [[12, 16], [16, 16]] })).toBeNull();
  return { s, path: s.map.paths[s.map.paths.length - 1], builders: adults };
}

const laidMetres = (path: Parameters<typeof laidSamples>[0]) => polylineLength(laidSamples(path)) * METRES_PER_UNIT;

/** Plays on until `seconds` of the working day have passed since the first section was laid. */
function playFromFirstSection(s: ReturnType<typeof world>['s'], path: ReturnType<typeof world>['path'], seconds: number) {
  let to = WORK_DAY.atWork;
  while (laidMetres(path) === 0 && to < WORK_DAY.leaveWork) stepWork(s, (to += 0.25 / PER_DAY));
  stepWork(s, to + seconds / PER_DAY);
}

describe('paving a path', () => {
  it('orders a path with nothing laid and nothing paid', () => {
    const s = bareWorld();
    const stock = { ...s.resources };
    applyCommand(s, { type: 'drawPath', points: [[12, 16], [16, 16]] });
    expect(laidSamples(s.map.paths.at(-1)!)).toEqual([]);
    expect(s.resources).toEqual(stock);
  });

  it('stays unlaid without a builder', () => {
    const { s, path } = world(0);
    advanceDay(s);
    expect(laidSamples(path)).toEqual([]);
  });

  it('is laid a metre every two thirds of a second once the builder has walked there', () => {
    const { s, path } = world(1);
    playFromFirstSection(s, path, 5 * balance.paths.secondsPerSection);
    expect(laidMetres(path)).toBeGreaterThanOrEqual(5);
    expect(laidMetres(path)).toBeLessThanOrEqual(7);
  });

  it('is laid twice as fast by two builders', () => {
    const { s, path } = world(2);
    playFromFirstSection(s, path, 5 * balance.paths.secondsPerSection);
    expect(laidMetres(path)).toBeGreaterThanOrEqual(9);
    expect(laidMetres(path)).toBeLessThanOrEqual(14);
  });

  it('only ever shows whole metres until it is finished', () => {
    const { s, path } = world(1);
    playFromFirstSection(s, path, 3.5 * balance.paths.secondsPerSection);
    expect(laidMetres(path) % 1).toBeCloseTo(0);
  });

  it('is finished in the end, and the builder is let go', () => {
    const { s, path, builders } = world(1);
    advanceDay(s);
    expect(path.built).toBeUndefined();
    expect(laidSamples(path)).toEqual(pathSamples(path));
    expect(builders[0].paving).toBeUndefined();
  });

  it('draws the builder at the end of what is laid', () => {
    const { s, path, builders } = world(1);
    playFromFirstSection(s, path, 6);
    const [x, y] = villagerPosition(s, builders[0], s.dayClock, true);
    const end = laidSamples(path).at(-1) as Pt;
    expect(Math.hypot(x - end[0], y - end[1])).toBeLessThan(0.5);
  });

  it('keeps how far it got through a save', () => {
    const { s, path } = world(1);
    playFromFirstSection(s, path, 5 * balance.paths.secondsPerSection);
    const loaded = deserialize(serialize(s));
    expect(laidSamples(loaded.map.paths.at(-1)!)).toEqual(laidSamples(path));
  });

  it('gives no bridge before the builder has laid it across the water', () => {
    const s = bareWorld();
    s.map.streams = [{ kind: 'creek', points: [[14, 10], [14, 22]], widths: [0.6, 0.6], levels: [0, 0] } as never];
    applyCommand(s, { type: 'drawPath', points: [[12, 16], [16, 16]] });
    expect(pathCrossings(s.map)).toEqual([]);
    delete s.map.paths.at(-1)!.built;
    expect(pathCrossings(s.map)).toHaveLength(1);
  });

  it('shows the paving builder at work, facing along the path and not some far site', () => {
    const { s, path, builders } = world(1);
    addBuilding(s, 'field', { x: 20, y: 8, rot: 0 });
    playFromFirstSection(s, path, 5 * balance.paths.secondsPerSection);
    const from = villagerPosition(s, builders[0], s.dayClock, true);
    expect(activityOf(s, builders[0], s.dayClock)).toBe('hammer');
    const [x, y] = workFocus(s, builders[0], s.dayClock, from)!;
    expect(y).toBeCloseTo(16, 0);
    expect(x).toBeGreaterThan(from[0]);
  });

  it('tells a waiting site that the builders are paving', () => {
    const { s, path } = world(1);
    const site = addBuilding(s, 'field', { x: 20, y: 8, rot: 0 });
    playFromFirstSection(s, path, 2);
    expect(siteStatus(s, site, s.dayClock).state).toBe('paving');
  });

  it('starts from the other end when the line was drawn from across water', () => {
    const s = bareWorld();
    s.map.streams = [{ kind: 'creek', points: [[10, 0], [10, s.map.height]], widths: [0.6, 0.6], levels: [0, 0] }];
    applyCommand(s, { type: 'drawPath', points: [[8, 16], [13, 16]] });
    expect(pathSamples(s.map.paths.at(-1)!)[0][0]).toBeCloseTo(13);
  });
});
