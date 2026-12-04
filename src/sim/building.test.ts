import { applyCommand } from './commands';
import {
  buildingCost,
  constructionStage,
  freeSpots,
  markPlot,
  placeBuilding,
  placementProblem,
  placeStreet,
} from './building';
import { tileAt } from './map';
import { createInitialState, type GameState } from './state';
import { advanceDay } from './tick';
import { unlockAll } from './unlocks';

function rich(): GameState {
  const s = createInitialState();
  unlockAll(s);
  Object.assign(s.resources, { wood: 1000, reed: 1000, clay: 1000 });
  return s;
}

/** A free street tile at the east end of the starting street, and the free tile above it. */
function streetEnd(s: GameState): [number, number] {
  let x = 0;
  const y = 13;
  for (let i = 0; i < s.map.width; i++) if (tileAt(s.map, i, y)?.street) x = i;
  return [x, y];
}

describe('streets and plots', () => {
  it('a street can go on open meadow but not on the pond', () => {
    const s = createInitialState();
    unlockAll(s);
    expect(placeStreet(s, 20, 20)).toBeNull();
    expect(tileAt(s.map, 20, 20)!.street).toBe(true);
    const pond = s.map.tiles.findIndex((t) => t.terrain === 'pond');
    expect(placeStreet(s, pond % s.map.width, Math.floor(pond / s.map.width))).not.toBeNull();
  });

  it('a plot must start beside the street and reaches 3 tiles away from it', () => {
    const s = createInitialState();
    expect(markPlot(s, 20, 20)).not.toBeNull();
    const [x, y] = streetEnd(s);
    expect(markPlot(s, x, y + 1)).toBeNull();
    const plot = s.plots[s.plots.length - 1];
    expect(plot.tiles).toEqual([
      [x, y + 1],
      [x, y + 2],
      [x, y + 3],
    ]);
  });
});

describe('placing buildings', () => {
  it('a house must go on an empty plot', () => {
    const s = rich();
    expect(placementProblem(s, 'house', 30, 15)).toMatch(/plot/);
    const [x, y] = streetEnd(s);
    markPlot(s, x, y - 1);
    expect(placementProblem(s, 'house', x, y - 1)).toBeNull();
  });

  it('placing takes the materials and starts a construction site', () => {
    const s = rich();
    const [x, y] = streetEnd(s);
    markPlot(s, x, y - 1);
    expect(placeBuilding(s, 'house', x, y - 1)).toBeNull();
    expect(s.resources).toMatchObject({ wood: 960, reed: 970, clay: 970 });
    const site = s.buildings[s.buildings.length - 1];
    expect(site).toMatchObject({ kind: 'house', done: false, progress: 0, required: 40 });
  });

  it('refuses when materials are short', () => {
    const s = createInitialState();
    s.resources.reed = 0;
    const [x, y] = streetEnd(s);
    markPlot(s, x, y - 1);
    expect(placeBuilding(s, 'house', x, y - 1)).toMatch(/materials/);
    expect(s.buildings.filter((b) => !b.done)).toHaveLength(0);
  });

  it('reed beds go next to the pond, clay pits on clay, huts next to the forest', () => {
    const s = rich();
    expect(freeSpots(s, 'reedBed').length).toBeGreaterThan(0);
    expect(freeSpots(s, 'clayPit').length).toBeGreaterThan(0);
    expect(placementProblem(s, 'reedBed', 15, 22)).toMatch(/pond/);
    expect(placementProblem(s, 'clayPit', 15, 22)).toMatch(/clay/);
    expect(placementProblem(s, 'woodcutterHut', 20, 22)).toMatch(/forest/);
    for (const [x, y] of freeSpots(s, 'clayPit')) expect(tileAt(s.map, x, y)!.terrain).toBe('clay');
  });

  it('the village green must be next to the street', () => {
    const s = rich();
    expect(placementProblem(s, 'green', 20, 22)).toMatch(/street/);
    const [x, y] = streetEnd(s);
    expect(placementProblem(s, 'green', x - 1, y + 1)).toBeNull();
  });

  it('buildings cannot overlap', () => {
    const s = rich();
    const [x, y] = streetEnd(s);
    expect(placeBuilding(s, 'green', x - 1, y + 1)).toBeNull();
    expect(placementProblem(s, 'green', x - 1, y + 1)).not.toBeNull();
  });
});

describe('house choices', () => {
  it('a shingle roof uses wood instead of reed', () => {
    expect(buildingCost('house', { size: 'small', roof: 'shingle', porch: false, shutters: '#000' })).toEqual({
      wood: 70,
      clay: 30,
      stone: 10,
    });
  });

  it('a large house costs half as much again, and a porch adds 5 wood', () => {
    expect(buildingCost('house', { size: 'large', roof: 'thatch', porch: true, shutters: '#000' })).toEqual({
      wood: 65,
      reed: 45,
      clay: 45,
      stone: 15,
    });
  });
});

describe('construction', () => {
  it('rises in stages: foundation, walls, roof, whitewash, done', () => {
    const b = { progress: 0, required: 40, done: false } as Parameters<typeof constructionStage>[0];
    expect(constructionStage(b)).toBe('foundation');
    expect(constructionStage({ ...b, progress: 10 })).toBe('walls');
    expect(constructionStage({ ...b, progress: 20 })).toBe('roof');
    expect(constructionStage({ ...b, progress: 30 })).toBe('whitewash');
    expect(constructionStage({ ...b, progress: 40, done: true })).toBe('done');
  });

  it('builders add 2 build points a day (adjusted for skill and trade)', () => {
    const s = rich();
    for (const v of s.villagers) v.job = 'idle';
    const worker = s.villagers.find((v) => v.name === 'Ion')!;
    worker.skills = {};
    worker.job = 'builder';
    const [x, y] = streetEnd(s);
    markPlot(s, x, y - 1);
    placeBuilding(s, 'house', x, y - 1);
    advanceDay(s);
    expect(s.buildings[s.buildings.length - 1].progress).toBeCloseTo(2);
  });

  it('build a house from start to finish', () => {
    const s = rich();
    const [x, y] = streetEnd(s);
    applyCommand(s, { type: 'placeStreet', x: x + 1, y });
    applyCommand(s, { type: 'markPlot', x: x + 1, y: y - 1 });
    applyCommand(s, { type: 'placeBuilding', kind: 'house', x: x + 1, y: y - 1 });
    const site = s.buildings[s.buildings.length - 1];
    expect(site.done).toBe(false);
    for (let i = 0; i < 60 && !site.done; i++) advanceDay(s);
    expect(site.done).toBe(true);
    expect(constructionStage(site)).toBe('done');
  });
});

describe('job places', () => {
  it('each finished field takes 2 farmers', () => {
    const s = createInitialState();
    for (const v of s.villagers) v.job = 'idle';
    for (let i = 0; i < 6; i++) applyCommand(s, { type: 'changeJobCount', job: 'farmer', delta: 1 });
    expect(s.villagers.filter((v) => v.job === 'farmer')).toHaveLength(4);
  });

  it('nobody can cut reed until a reed bed is built', () => {
    const s = createInitialState();
    applyCommand(s, { type: 'changeJobCount', job: 'reedCutter', delta: 1 });
    expect(s.villagers.filter((v) => v.job === 'reedCutter')).toHaveLength(0);
  });
});

describe('storage', () => {
  it('stores hold 500 of each resource, +300 per storehouse', () => {
    const s = createInitialState();
    unlockAll(s);
    s.resources.wood = 499;
    for (const v of s.villagers) v.job = v.name === 'Ion' ? 'woodcutter' : 'idle';
    advanceDay(s);
    expect(s.resources.wood).toBe(500);
    const [x, y] = streetEnd(s);
    markPlot(s, x, y - 1);
    s.resources.clay = 100;
    placeBuilding(s, 'storehouse', x, y - 1);
    s.buildings[s.buildings.length - 1].done = true;
    s.resources.wood = 799;
    advanceDay(s);
    expect(s.resources.wood).toBe(800);
  });
});
