import { applyCommand } from './commands';
import {
  addBuilding,
  buildingCost,
  constructionStage,
  freeSpots,
  markPlot,
  placeBuilding,
  placementProblem,
} from './building';
import { tileAt } from './map';
import { createFullVillage, createInitialState, type GameState } from './state';
import { vertexHeight } from './terrain';
import { advanceDay } from './tick';
import { unlockAll } from './unlocks';

function rich(): GameState {
  const s = createFullVillage();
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
  it('a path makes street tiles on open meadow but cannot go into the pond', () => {
    const s = createFullVillage();
    unlockAll(s);
    expect(applyCommand(s, { type: 'drawPath', points: [[21.5, 17.5], [25.5, 17.5]] })).toBeNull();
    expect(tileAt(s.map, 23, 17)!.street).toBe(true);
    const pond = s.map.tiles.findIndex((t) => t.terrain === 'pond');
    const px = (pond % s.map.width) + 0.5;
    const py = Math.floor(pond / s.map.width) + 0.5;
    expect(applyCommand(s, { type: 'drawPath', points: [[px, py], [px + 1, py]] })).toMatch(/pond/);
  });

  it('a plot must start beside the street and reaches 3 tiles away from it', () => {
    const s = createFullVillage();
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
    const s = createFullVillage();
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
    expect(placementProblem(s, 'reedBed', 21, 17)).toMatch(/pond/);
    expect(placementProblem(s, 'clayPit', 21, 17)).toMatch(/clay/);
    expect(placementProblem(s, 'woodcutterHut', 21, 17)).toMatch(/forest/);
    for (const [x, y] of freeSpots(s, 'clayPit')) expect(tileAt(s.map, x, y)!.terrain).toBe('clay');
  });

  it('the village green must be next to the street', () => {
    const s = rich();
    expect(placementProblem(s, 'green', 21, 17)).toMatch(/street/);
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
    applyCommand(s, { type: 'drawPath', points: [[x + 0.5, y + 0.5], [x + 2.5, y + 0.5]] });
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
    const s = createFullVillage();
    for (const v of s.villagers) v.job = 'idle';
    for (let i = 0; i < 6; i++) applyCommand(s, { type: 'changeJobCount', job: 'farmer', delta: 1 });
    expect(s.villagers.filter((v) => v.job === 'farmer')).toHaveLength(4);
  });

  it('nobody can cut reed until a reed bed is built', () => {
    const s = createFullVillage();
    applyCommand(s, { type: 'changeJobCount', job: 'reedCutter', delta: 1 });
    expect(s.villagers.filter((v) => v.job === 'reedCutter')).toHaveLength(0);
  });
});

describe('storage', () => {
  it('stores hold 500 of each resource, +300 per storehouse', () => {
    const s = createFullVillage();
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

describe('building on uneven ground', () => {
  const corners = (s: GameState, x: number, y: number, w: number, h: number) => {
    const out: number[] = [];
    for (let cy = y; cy <= y + h; cy++) for (let cx = x; cx <= x + w; cx++) out.push(vertexHeight(s.map, cx, cy));
    return out;
  };
  /** The free spot for `kind` whose ground slopes the most. */
  function steepestSpot(s: GameState, kind: 'field' | 'reedBed'): [number, number] {
    const [w, h] = kind === 'field' ? [3, 3] : [2, 2];
    let best: [number, number] = [0, 0];
    let most = -1;
    for (const [x, y] of freeSpots(s, kind)) {
      // Away from the lake for fields, whose shore corners stay at the water's level.
      let wet = false;
      for (let ty = y - 1; ty <= y + h; ty++) for (let tx = x - 1; tx <= x + w; tx++) if (tileAt(s.map, tx, ty)?.terrain === 'pond') wet = true;
      if (wet && kind === 'field') continue;
      const c = corners(s, x, y, w, h);
      const relief = Math.max(...c) - Math.min(...c);
      if (relief > most) [best, most] = [[x, y], relief];
    }
    return best;
  }

  it('levels the ground under a new building', () => {
    const s = rich();
    const [x, y] = steepestSpot(s, 'field');
    const before = corners(s, x, y, 3, 3);
    expect(Math.max(...before) - Math.min(...before)).toBeGreaterThan(0.05);
    addBuilding(s, 'field', x, y);
    const after = corners(s, x, y, 3, 3);
    expect(Math.max(...after) - Math.min(...after)).toBeLessThan(1e-9);
  });

  it('never lifts the lake shore above the water when levelling beside it', () => {
    for (const seed of [1, 2, 3, 4, 5]) {
      const s = createInitialState(seed);
      unlockAll(s);
      const [x, y] = steepestSpot(s, 'reedBed');
      addBuilding(s, 'reedBed', x, y);
      for (let vy = y; vy <= y + 2; vy++)
        for (let vx = x; vx <= x + 2; vx++) {
          const wet = [[vx - 1, vy - 1], [vx, vy - 1], [vx - 1, vy], [vx, vy]].some(([tx, ty]) => tileAt(s.map, tx, ty)?.terrain === 'pond');
          if (wet) expect(vertexHeight(s.map, vx, vy)).toBeLessThanOrEqual(s.map.waterLevel! + 1e-9);
        }
    }
  });
});

/** Whether any tile of the rectangle is lake, whose shore corners the builders leave at the water's level. */
function wetNear(s: GameState, x: number, y: number, w: number, h: number): boolean {
  for (let ty = y; ty < y + h; ty++) for (let tx = x; tx < x + w; tx++) if (tileAt(s.map, tx, ty)?.terrain === 'pond') return true;
  return false;
}

describe('levelling beside another building', () => {
  it('keeps a standing neighbour level, and levels the new site to meet it', () => {
    for (const seed of [1, 2, 3, 4, 5, 6]) {
      const s = createInitialState(seed);
      unlockAll(s);
      // Two fields side by side, outside the level clearing.
      const c = s.map.clearing!;
      const pair = freeSpots(s, 'field').find(([x, y]) => x + 6 <= s.map.width && placementProblem(s, 'field', x + 3, y) === null && !wetNear(s, x - 1, y - 1, 8, 5) && (x + 6 < c.x - 1 || x > c.x + c.w || y + 3 < c.y - 1 || y > c.y + c.h));
      if (!pair) continue;
      const [x, y] = pair;
      addBuilding(s, 'field', x, y);
      addBuilding(s, 'field', x + 3, y);
      for (const fx of [x, x + 3]) {
        const c: number[] = [];
        for (let cy = y; cy <= y + 3; cy++) for (let cx = fx; cx <= fx + 3; cx++) c.push(vertexHeight(s.map, cx, cy));
        expect(Math.max(...c) - Math.min(...c)).toBeLessThan(1e-9);
      }
    }
  });
});
