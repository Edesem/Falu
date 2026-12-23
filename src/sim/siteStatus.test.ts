import { placeBuilding, plotHousePose, markPlot } from './building';
import { siteStatus } from './siteStatus';
import { WORK_DAY } from './orders';
import { buildSpot } from './slots';
import { createFullVillage, type GameState } from './state';
import { unlockAll } from './unlocks';
import { WITH_LAKE } from './testing/lakeGame';

function siteGame(): { s: GameState; id: number } {
  const s = createFullVillage(1, 'T', WITH_LAKE);
  unlockAll(s);
  Object.assign(s.resources, { wood: 1000, reed: 1000, clay: 1000 });
  for (const v of s.villagers) v.job = 'idle';
  expect(markPlot(s, 24.5, 14.5)).toBeNull();
  const pose = plotHousePose(s.plots[s.plots.length - 1], 'house');
  expect(placeBuilding(s, 'house', pose.x, pose.y, pose.rot)).toBeNull();
  return { s, id: s.buildings[s.buildings.length - 1].id };
}

describe('siteStatus', () => {
  it('starts at 0% and says a builder is needed when nobody is on the job', () => {
    const { s, id } = siteGame();
    const b = s.buildings.find((x) => x.id === id)!;
    const st = siteStatus(s, b, 0.2);
    expect(st).toMatchObject({ fraction: 0, percent: 0, stage: 'foundation', crew: 0, state: 'needsBuilder' });
  });

  it('reports the share done and counts builders by job', () => {
    const { s, id } = siteGame();
    const b = s.buildings.find((x) => x.id === id)!;
    s.villagers.find((v) => v.age >= 20)!.job = 'builder';
    b.progress = b.required * 0.5;
    const st = siteStatus(s, b, 0.2);
    expect(st).toMatchObject({ fraction: 0.5, percent: 50, crew: 1, state: 'working', stage: 'roof' });
  });

  it('counts villagers sent to the site by order', () => {
    const { s, id } = siteGame();
    const b = s.buildings.find((x) => x.id === id)!;
    const v = s.villagers.find((x) => x.age >= 20)!;
    v.task = { type: 'build', buildingId: id, previousJob: 'idle' };
    expect(siteStatus(s, b, 0.2)).toMatchObject({ crew: 1, state: 'working' });
  });

  it('rounds down, so a site is never shown as finished before it is', () => {
    const { s, id } = siteGame();
    const b = s.buildings.find((x) => x.id === id)!;
    s.villagers.find((v) => v.age >= 20)!.job = 'builder';
    b.progress = b.required - 0.1;
    expect(siteStatus(s, b, 0.2).percent).toBe(99);
  });

  it('says the builders are home when the working day is over', () => {
    const { s, id } = siteGame();
    const b = s.buildings.find((x) => x.id === id)!;
    s.villagers.find((v) => v.age >= 20)!.job = 'builder';
    expect(siteStatus(s, b, WORK_DAY.leaveWork + 0.01)).toMatchObject({ state: 'homeForNight', crew: 1 });
  });

  it('works from the first moment of the day (no wait for the usual hour)', () => {
    const { s, id } = siteGame();
    const b = s.buildings.find((x) => x.id === id)!;
    const builder = s.villagers.find((v) => v.age >= 20)!;
    builder.job = 'builder';
    const [x, y] = buildSpot(s, b, 0); // camped beside it: no walk
    builder.camp = { x, y };
    expect(siteStatus(s, b, 0)).toMatchObject({ state: 'working' });
  });

  it('says builders are on the way, not on it, until they have walked there', () => {
    const { s, id } = siteGame();
    const b = s.buildings.find((x) => x.id === id)!;
    const [first, second] = s.villagers.filter((v) => v.age >= 20);
    first.job = 'builder';
    first.camp = { x: b.x + 60, y: b.y };
    expect(siteStatus(s, b, 0.02)).toMatchObject({ state: 'onTheWay', crew: 1 });
    second.task = { type: 'build', buildingId: id, previousJob: 'idle' };
    second.camp = { x: b.x + 60, y: b.y };
    expect(siteStatus(s, b, 0.02)).toMatchObject({ state: 'onTheWay', crew: 2 });
    second.camp = { x: b.x + 1, y: b.y + 1 };
    expect(siteStatus(s, b, 0.05)).toMatchObject({ state: 'working', crew: 1 }); // only the one who is there
  });

  it('does not say builders are paving once the working day is over', () => {
    const { s, id } = siteGame();
    const b = s.buildings.find((x) => x.id === id)!;
    const builder = s.villagers.find((v) => v.age >= 20)!;
    builder.job = 'builder';
    builder.paving = { from: [b.x, b.y], to: [b.x, b.y], t: 1 };
    expect(siteStatus(s, b, 0.2).state).toBe('paving');
    expect(siteStatus(s, b, WORK_DAY.leaveWork + 0.01).state).toBe('homeForNight');
  });

  it('a younger site waits its turn while the builders finish an older one', () => {
    const { s, id } = siteGame();
    s.villagers.find((v) => v.age >= 20)!.job = 'builder';
    const second = s.buildings.find((x) => x.id === id)!;
    // Put an older unfinished site ahead of it in the list.
    const older = { ...second, id: second.id - 1000 };
    s.buildings.unshift(older);
    expect(siteStatus(s, second, 0.2)).toMatchObject({ state: 'queued', crew: 0 });
    expect(siteStatus(s, older, 0.2)).toMatchObject({ state: 'working', crew: 1 });
  });

  it('a finished building is 100% with no state to report', () => {
    const { s, id } = siteGame();
    const b = s.buildings.find((x) => x.id === id)!;
    b.progress = b.required;
    b.done = true;
    expect(siteStatus(s, b, 0.2)).toMatchObject({ fraction: 1, percent: 100, state: 'done', stage: 'done' });
  });
});
