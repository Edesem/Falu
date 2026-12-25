import { WITH_LAKE } from './testing/lakeGame';
import balance from './balance.json';
import { applyCommand } from './commands';
import {
  addBuilding,
  buildingCost,
  constructionStage,
  hasSpot,
  hasSpots,
  searchSpots,
  markPlot,
  planPlot,
  placeBuilding,
  placementProblem,
  plotHousePose,
  type Pose,
  spotKey,
} from './building';
import { obbCorners } from './geom';
import { stepWork, WORK_DAY } from './orders';
import { buildSpot } from './slots';
import { BUILDING_SPECS, type BuildingKind, type Plot } from './map';
import { isOpenGround } from './world';
import { type GameState, type Villager } from './state';
/** These tests place buildings anywhere on the map, so the fog is lifted. */
import { createOpenFullVillage as createFullVillage } from './testing/openMap';
import { bareWorld, poseFor } from './testing/testPose';
import { resolvePose } from './building';
import { refillBushes } from './nodes';
import { inRegion } from './world';
import { advanceDay } from './tick';
import { unlockAll } from './unlocks';
import { reveal } from './fog';

function rich(): GameState {
  const s = createFullVillage(1, 'T', WITH_LAKE);
  unlockAll(s);
  Object.assign(s.resources, { wood: 1000, reed: 1000, clay: 1000 });
  return s;
}

/** Marks a free plot below the east end of the starting path, and returns it with the pose of a house at its front. */
function freePlot(s: GameState): { plot: Plot; pose: Pose } {
  expect(markPlot(s, 24.5, 14.5)).toBeNull();
  const plot = s.plots[s.plots.length - 1];
  return { plot, pose: plotHousePose(plot, 'house') };
}

/** As if they had camped on their place beside the site: no walk before work. */
function wakeOnSite(s: GameState, v: Villager, site: GameState['buildings'][number]) {
  const [x, y] = buildSpot(s, site, 0);
  v.camp = { x, y };
}

describe('streets and plots', () => {
  it('a path covers open meadow but cannot go into the pond', () => {
    const s = createFullVillage(1, 'T', WITH_LAKE);
    unlockAll(s);
    expect(applyCommand(s, { type: 'drawPath', points: [[21.5, 17.5], [25.5, 17.5]] })).toBeNull();
    expect(isOpenGround(s, 23.5, 17.5)).toBe(false);
    const pond = s.map.regions.find((r) => r.kind === 'pond')!;
    const [px, py] = pond.points[0];
    expect(applyCommand(s, { type: 'drawPath', points: [[px, py], [px + 1, py]] })).toMatch(/pond/);
  });

  it('a plot must start beside the path and reaches 3 units away from it, square to it', () => {
    const s = createFullVillage(1, 'T', WITH_LAKE);
    expect(markPlot(s, 20.5, 20.5)).not.toBeNull();
    const { plot } = freePlot(s);
    // The path runs east along y = 13.5, the click was south of it: the plot reaches south, its front just clear of the path.
    expect(plot).toMatchObject({ x: 24.5, w: balance.placement.plot.width, h: 3 });
    expect(plot.y).toBeCloseTo(13.5 + balance.paths.width / 2 + 0.05 + 1.5, 1);
    expect(Math.cos(plot.rot)).toBeCloseTo(1);
    expect(plot.pathId).toBe(s.map.paths[0].id);
  });
});

describe('placing buildings', () => {
  it('a house must go on an empty plot', () => {
    const s = rich();
    expect(placementProblem(s, 'house', poseFor(s, 'gatherersHut'))).toMatch(/plot/);
    const { pose } = freePlot(s);
    expect(placementProblem(s, 'house', pose)).toBeNull();
  });

  it('placing takes the materials and starts a construction site', () => {
    const s = rich();
    const { pose } = freePlot(s);
    expect(placeBuilding(s, 'house', pose.x, pose.y, pose.rot)).toBeNull();
    expect(s.resources).toMatchObject({ wood: 880, reed: 960, clay: 960 });
    const site = s.buildings[s.buildings.length - 1];
    expect(site).toMatchObject({ kind: 'house', done: false, progress: 0, required: balance.buildings.house.buildPoints });
  });

  it('refuses when materials are short', () => {
    const s = createFullVillage(1, 'T', WITH_LAKE);
    s.resources.reed = 0;
    const { pose } = freePlot(s);
    expect(placeBuilding(s, 'house', pose.x, pose.y, pose.rot)).toMatch(/materials/);
    expect(s.buildings.filter((b) => !b.done)).toHaveLength(0);
  });

  it('refuses a second house on a plot that is already built on', () => {
    const s = rich();
    const { pose } = freePlot(s);
    expect(placeBuilding(s, 'house', pose.x, pose.y, pose.rot)).toBeNull();
    expect(placementProblem(s, 'house', pose)).toMatch(/already built/);
  });

  it('reed beds go next to the pond, clay pits on clay, huts next to the forest', () => {
    const s = rich();
    for (const kind of ['reedBed', 'clayPit', 'woodcutterHut'] as const) expect(hasSpot(s, kind)).toBe(true);
    const far = { x: 21, y: 17, rot: 0 };
    expect(placementProblem(s, 'reedBed', far)).toMatch(/pond/);
    expect(placementProblem(s, 'clayPit', far)).toMatch(/clay/);
    expect(placementProblem(s, 'woodcutterHut', far)).toMatch(/forest/);
    const pit = poseFor(s, 'clayPit');
    for (const c of obbCorners({ ...pit, w: 2, h: 2 })) expect(inRegion(s.map, 'clay', c[0], c[1])).toBe(true);
    // Three full-map spot scans: about 5 s on a quiet machine, so the 5 s default flakes under CI load.
  }, 30_000);

  it('the village green must be next to the street', () => {
    const s = rich();
    expect(placementProblem(s, 'green', { x: 21, y: 17.5, rot: 0 })).toMatch(/street/);
    // A 3x3 green just south of the path (y = 13.5): its edge 0.15 clear of the path's edge.
    expect(placementProblem(s, 'green', { x: 22, y: 15.85, rot: 0 })).toBeNull();
  });

  it('buildings cannot overlap', () => {
    const s = rich();
    expect(placeBuilding(s, 'green', 22, 15.85, 0)).toBeNull();
    expect(placementProblem(s, 'green', { x: 22, y: 15.85, rot: 0 })).not.toBeNull();
    expect(placementProblem(s, 'green', { x: 22.5, y: 15.85, rot: 0.3 })).not.toBeNull();
  });
});

describe('house choices', () => {
  it('a shingle roof uses wood instead of reed', () => {
    expect(buildingCost('house', { size: 'small', roof: 'shingle', porch: false, shutters: '#000' })).toEqual({
      wood: 160,
      clay: 40,
      stone: 20,
    });
  });

  it('a large house costs half as much again, and a porch adds 50 wood', () => {
    expect(buildingCost('house', { size: 'large', roof: 'thatch', porch: true, shutters: '#000' })).toEqual({
      wood: 230,
      reed: 60,
      clay: 60,
      stone: 30,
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

  it('builders add 3 build points per second of work, live as the day runs (adjusted for skill and trade)', () => {
    const s = rich();
    for (const v of s.villagers) v.job = 'idle';
    const worker = s.villagers.find((v) => v.name === 'Ion')!;
    worker.skills = {};
    worker.job = 'builder';
    const { pose } = freePlot(s);
    placeBuilding(s, 'house', pose.x, pose.y, pose.rot);
    const site = s.buildings[s.buildings.length - 1];
    wakeOnSite(s, worker, site);
    const perDay = (balance.secondsPerDay - balance.nightSeconds) / balance.nightStartsAt;
    const at = 10 / perDay; // the day starts at dawn: the work counts from the first second
    stepWork(s, at);
    expect(site.progress).toBeCloseTo(30, 0);
    stepWork(s, at + 5 / perDay);
    expect(site.progress).toBeCloseTo(45, 0);
  });

  it('a house is finished in 100 seconds of one builder\'s work', () => {
    const s = rich();
    for (const v of s.villagers) v.job = 'idle';
    const worker = s.villagers.find((v) => v.name === 'Ion')!;
    worker.skills = {};
    worker.job = 'builder';
    const { pose } = freePlot(s);
    placeBuilding(s, 'house', pose.x, pose.y, pose.rot);
    const site = s.buildings[s.buildings.length - 1];
    wakeOnSite(s, worker, site);
    const perDay = (balance.secondsPerDay - balance.nightSeconds) / balance.nightStartsAt;
    stepWork(s, 99 / perDay);
    expect(site.done).toBe(false);
    stepWork(s, 101 / perDay);
    expect(site.done).toBe(true);
  });

  it('a house placed at dawn starts rising at once, not at the usual hour for work', () => {
    const s = rich();
    for (const v of s.villagers) v.job = 'idle';
    const worker = s.villagers.find((v) => v.name === 'Ion')!;
    worker.skills = {};
    worker.job = 'builder';
    s.dayClock = 0;
    const { pose } = freePlot(s);
    placeBuilding(s, 'house', pose.x, pose.y, pose.rot);
    const site = s.buildings[s.buildings.length - 1];
    wakeOnSite(s, worker, site);
    const perDay = (balance.secondsPerDay - balance.nightSeconds) / balance.nightStartsAt;
    expect(WORK_DAY.atWork * perDay).toBeGreaterThan(3); // the dead time there would be
    stepWork(s, 3 / perDay);
    expect(site.progress).toBeGreaterThan(2.5);
  });

  it('a villager sent to build at dawn starts work when they reach the site, not from the first second', () => {
    const s = rich();
    for (const v of s.villagers) v.job = 'idle';
    const worker = s.villagers.find((v) => v.name === 'Ion')!;
    worker.skills = {};
    s.dayClock = 0;
    const { pose } = freePlot(s);
    placeBuilding(s, 'house', pose.x, pose.y, pose.rot);
    const site = s.buildings[s.buildings.length - 1];
    expect(applyCommand(s, { type: 'orderVillager', villagerId: worker.id, target: { type: 'building', id: site.id } })).toBeNull();
    const perDay = (balance.secondsPerDay - balance.nightSeconds) / balance.nightStartsAt;
    stepWork(s, 3 / perDay);
    expect(site.progress).toBe(0); // still walking from the yard
    stepWork(s, 0.3);
    expect(site.progress).toBeGreaterThan(0); // on the site, and working
  });

  it('with no builder and nobody sent, a site stays at 0', () => {
    const s = rich();
    for (const v of s.villagers) v.job = 'idle';
    s.dayClock = 0;
    const { pose } = freePlot(s);
    placeBuilding(s, 'house', pose.x, pose.y, pose.rot);
    const site = s.buildings[s.buildings.length - 1];
    stepWork(s, 0.3);
    expect(0.3).toBeGreaterThan(WORK_DAY.atWork); // the step covers the whole of the old dead time and well past it
    expect(site.progress).toBe(0);
  });

  it('build a house with a shingle roof in a Saxon village, whatever was picked', () => {
    const s = rich();
    s.identity = 'saxon';
    s.nodes = s.nodes.filter((n) => Math.hypot(n.x - 27, n.y - 13.5) > 3);
    expect(applyCommand(s, { type: 'drawPath', points: [[26.5, 13.5], [27.5, 13.5]] })).toBeNull();
    expect(markPlot(s, 27, 12.6)).toBeNull();
    const pose = plotHousePose(s.plots[s.plots.length - 1], 'house');
    const house = { size: 'small' as const, roof: 'thatch' as const, porch: false, shutters: '#3b6ea5' };
    expect(applyCommand(s, { type: 'placeBuilding', kind: 'house', x: pose.x, y: pose.y, rot: pose.rot, house })).toBeNull();
    const site = s.buildings[s.buildings.length - 1];
    expect(site.house!.roof).toBe('shingle');
    expect(site.paid!.reed).toBeUndefined();
  });

  it('build a house from start to finish', () => {
    const s = rich();
    s.nodes = s.nodes.filter((n) => Math.hypot(n.x - 27, n.y - 13.5) > 3); // the test lays its own path here, whatever the map put there
    expect(applyCommand(s, { type: 'drawPath', points: [[26.5, 13.5], [27.5, 13.5]] })).toBeNull();
    expect(markPlot(s, 27, 12.6)).toBeNull(); // a plot already built
    const pose = plotHousePose(s.plots[s.plots.length - 1], 'house');
    expect(applyCommand(s, { type: 'placeBuilding', kind: 'house', x: pose.x, y: pose.y, rot: pose.rot })).toBeNull();
    const site = s.buildings[s.buildings.length - 1];
    expect(site.done).toBe(false);
    for (let i = 0; i < 60 && !site.done; i++) advanceDay(s);
    expect(site.done).toBe(true);
    expect(constructionStage(site)).toBe('done');
  });
});

describe('job places', () => {
  it('each finished field takes 2 farmers', () => {
    const s = createFullVillage(1, 'T', WITH_LAKE);
    for (const v of s.villagers) v.job = 'idle';
    for (let i = 0; i < 6; i++) applyCommand(s, { type: 'changeJobCount', job: 'farmer', delta: 1 });
    expect(s.villagers.filter((v) => v.job === 'farmer')).toHaveLength(4);
  });

  it('nobody can cut reed until a reed bed is built', () => {
    const s = createFullVillage(1, 'T', WITH_LAKE);
    applyCommand(s, { type: 'changeJobCount', job: 'reedCutter', delta: 1 });
    expect(s.villagers.filter((v) => v.job === 'reedCutter')).toHaveLength(0);
  });
});

describe('storage', () => {
  it('stores hold 500 of each resource, +300 per storehouse', () => {
    const s = createFullVillage(1, 'T', WITH_LAKE);
    unlockAll(s);
    s.resources.wood = 499;
    for (const v of s.villagers) v.job = v.name === 'Ion' ? 'woodcutter' : 'idle';
    advanceDay(s);
    // Cutters stop at the full mark and the houses burn a little after that, so the stores end just under it.
    expect(s.resources.wood).toBeLessThanOrEqual(500);
    expect(s.resources.wood).toBeGreaterThan(490);
    const pose = poseFor(s, 'storehouse');
    s.resources.clay = 100;
    expect(placeBuilding(s, 'storehouse', pose.x, pose.y, pose.rot)).toBeNull();
    s.buildings[s.buildings.length - 1].done = true;
    s.resources.wood = 799;
    advanceDay(s);
    expect(s.resources.wood).toBeLessThanOrEqual(800);
    expect(s.resources.wood).toBeGreaterThan(790);
  });
});

describe('hasSpot memo', () => {
  it('does not scan the map again when a day passes with nothing placement-relevant changed', () => {
    const s = createFullVillage(1, 'T', WITH_LAKE);
    unlockAll(s);
    expect(hasSpot(s, 'field')).toBe(true);
    let scans = 0;
    const probe = { onScan: () => scans++ };
    expect(hasSpot(s, 'field', probe)).toBe(true);
    expect(scans).toBe(0);
    // Villagers walk, stores change and days pass; none of it moves where a field may go.
    s.day += 1;
    s.resources.wood += 5;
    expect(hasSpot(s, 'field', probe)).toBe(true);
    expect(scans).toBe(0);
  });

  it('scans again when a building goes up', () => {
    const s = rich();
    let scans = 0;
    const probe = { onScan: () => scans++ };
    hasSpot(s, 'field', probe);
    expect(scans).toBe(1);
    expect(placeBuilding(s, 'field', ...(Object.values(poseFor(s, 'field')) as [number, number, number]))).toBeNull();
    hasSpot(s, 'field', probe);
    expect(scans).toBe(2);
  });
});

describe('hasSpot memo and maturing trees', () => {
  it('a tree maturing rescans only the kinds that need the forest', () => {
    const s = bareWorld();
    unlockAll(s);
    const mature = balance.nodes.tree.matureStock;
    s.nodes.push({ id: 9001, kind: 'tree', x: 5, y: 5, amount: mature - 1 });
    const scanned: BuildingKind[] = [];
    const probe = { onScan: (k: BuildingKind) => scanned.push(k) };
    const kinds = Object.keys(BUILDING_SPECS) as BuildingKind[];
    const forestKinds = kinds.filter((k) => BUILDING_SPECS[k].rule === 'nearForest');
    expect(forestKinds.length).toBeGreaterThan(0);
    hasSpots(s, kinds, probe);
    scanned.length = 0;
    s.nodes.find((n) => n.id === 9001)!.amount = mature;
    hasSpots(s, kinds, probe);
    expect(scanned.sort()).toEqual([...forestKinds].sort());
  });
});

describe('hasSpot on a tight clay site', () => {
  it('finds a pit that fits only between the coarse lattice points', () => {
    const s = bareWorld();
    unlockAll(s);
    // A 2.2 square of clay for a 2 by 2 pit: its centre must lie in a 0.2 wide window that holds no multiple of 0.5.
    const [x0, y0] = [10.1, 10.1];
    s.map.regions = [{ kind: 'clay', points: [[x0, y0], [x0 + 2.2, y0], [x0 + 2.2, y0 + 2.2], [x0, y0 + 2.2]] }];
    s.nodes = [];
    expect(placementProblem(s, 'clayPit', { x: x0 + 1.1, y: y0 + 1.1, rot: 0 })).toBeNull();
    expect(hasSpot(s, 'clayPit')).toBe(true);
  });
});

describe('hasSpots', () => {
  it('works out the memo key once for any number of kinds, and agrees with hasSpot', () => {
    const s = rich();
    const kinds = Object.keys(BUILDING_SPECS) as BuildingKind[];
    let keys = 0;
    const all = hasSpots(s, kinds, { onKey: () => keys++ });
    expect(keys).toBe(1);
    for (const kind of kinds) expect(all[kind]).toBe(hasSpot(s, kind));
  });
});

describe('searchSpots', () => {
  it('pauses often, so a caller can spread the search over many frames, and ends with the same answer', () => {
    const s = bareWorld();
    unlockAll(s);
    // Something covers the whole map: every pose is tried and refused.
    s.buildings.push({ id: 900, kind: 'green', x: 20, y: 20, rot: 0, w: 1000, h: 1000, progress: 1, required: 1, done: true });
    const kinds: BuildingKind[] = ['field', 'cowshed'];
    const search = searchSpots(s, kinds);
    let pauses = 0;
    let step = search.next();
    while (!step.done) {
      pauses++;
      step = search.next();
    }
    expect(pauses).toBeGreaterThan(20);
    expect(step.value).toEqual({ field: false, cowshed: false });
    expect(hasSpots(s, kinds)).toEqual(step.value);
  });

  it('pauses while it passes over ground with no path near, too', () => {
    const s = bareWorld();
    unlockAll(s);
    s.buildings.push({ id: 900, kind: 'green', x: 20, y: 20, rot: 0, w: 1000, h: 1000, progress: 1, required: 1, done: true });
    const pauses = () => {
      s.nextId++; // a fresh memo
      const search = searchSpots(s, ['field']);
      let n = 0;
      while (!search.next().done) n++;
      return n;
    };
    s.map.paths = [];
    const without = pauses();
    // One short path: the whole lattice is walked once more, looking for spots beside it.
    s.map.paths.push({ id: 500, points: [[10, 10], [12, 10]], width: 1.1 });
    expect(pauses()).toBeGreaterThan(without * 1.2);
  });

  it('tries only the ground that has been seen: most of a new map is fog, where nothing may stand', () => {
    const s = bareWorld();
    unlockAll(s);
    const pausesFor = () => {
      s.nextId++; // a fresh memo
      const search = searchSpots(s, ['field']);
      let pauses = 0;
      while (!search.next().done) pauses++;
      return pauses;
    };
    const blocked = { id: 900, kind: 'green', x: 20, y: 20, rot: 0, w: 1000, h: 1000, progress: 1, required: 1, done: true } as const;
    s.buildings.push({ ...blocked });
    const everywhere = pausesFor();
    s.explored.fill(0);
    reveal(s, 20, 20, 5);
    expect(pausesFor()).toBeLessThan(everywhere / 5);
    s.buildings.pop();
    expect(hasSpot(s, 'field')).toBe(true);
  });

  it('does not pass off an answer from before a change as the answer after it', () => {
    const s = bareWorld();
    unlockAll(s);
    const explored = s.explored;
    s.explored = explored.map(() => 0);
    const search = searchSpots(s, ['field']);
    search.next();
    s.nextId++; // something was built meanwhile
    while (!search.next().done);
    s.explored = explored;
    expect(hasSpot(s, 'field')).toBe(true);
  });
});

describe('building over a picked-clean bush', () => {
  it('removes the emptied bush, so refilling cannot put berries inside the walls', () => {
    const s = bareWorld();
    s.nodes.push({ id: 900, kind: 'bush', x: 15, y: 15, amount: 0 });
    addBuilding(s, 'house', { x: 15, y: 15, rot: 0 });
    refillBushes(s);
    expect(s.nodes.some((n) => n.id === 900)).toBe(false);
  });
});

describe('building on a live berry bush', () => {
  it('refuses a building whose box covers a bush', () => {
    const s = bareWorld();
    const pose = poseFor(s, 'field');
    s.nodes.push({ id: 901, kind: 'bush', x: pose.x, y: pose.y, amount: 5 });
    expect(placementProblem(s, 'field', pose)).toBe('A bush is in the way');
    expect(placeBuilding(s, 'field', pose.x, pose.y, pose.rot)).toBe('A bush is in the way');
    expect(s.buildings).toHaveLength(0);
  });

  it('refuses a house plot that covers a bush', () => {
    const s = bareWorld();
    s.map.paths.push({ id: 500, points: [[10, 14], [30, 14]], width: 1.1 });
    expect(markPlot(s, 24.5, 14.5)).toBeNull();
    const plot = s.plots[0];
    s.plots = [];
    s.nodes.push({ id: 902, kind: 'bush', x: plot.x, y: plot.y, amount: 5 });
    expect(markPlot(s, 24.5, 14.5)).toBe('A bush is in the way');
    expect(s.plots).toHaveLength(0);
  });
});

describe('hasSpot on a diagonal path', () => {
  it('counts a pose lined up with the path at any angle, as a click would', () => {
    const s = bareWorld();
    const angle = Math.PI / 6;
    const tau: [number, number] = [Math.cos(angle), Math.sin(angle)];
    const n: [number, number] = [-Math.sin(angle), Math.cos(angle)];
    const P0 = { x: 18, y: 14 };
    // The path runs 2.2 beside the lattice point P0; walls of stones 4.2 either side of it leave a corridor so tight
    // that only a box lined up with the path fits, and only with its centre near P0.
    const start: [number, number] = [P0.x - 2.2 * n[0] - 25 * tau[0], P0.y - 2.2 * n[1] - 25 * tau[1]];
    const end: [number, number] = [P0.x - 2.2 * n[0] + 25 * tau[0], P0.y - 2.2 * n[1] + 25 * tau[1]];
    s.map.paths.push({ id: 500, points: [start, end], width: 1.1 });
    let id = 600;
    for (const side of [4.2, -4.2]) {
      for (let t = -25; t <= 25; t += 0.4) {
        const x = P0.x - 2.2 * n[0] + side * n[0] + t * tau[0];
        const y = P0.y - 2.2 * n[1] + side * n[1] + t * tau[1];
        s.nodes.push({ id: id++, kind: 'stone', x, y, amount: 10 });
      }
    }
    const pose = resolvePose(s, 'green', P0.x, P0.y, angle);
    expect(placementProblem(s, 'green', pose)).toBeNull();
    expect(hasSpot(s, 'green')).toBe(true);
  });
});

describe('markPlot with no candidates', () => {
  it('refuses with a reason instead of reporting success', () => {
    const plot = balance.placement.plot;
    const was = plot.candidateCount;
    const s = rich();
    plot.candidateCount = 0;
    try {
      const before = s.plots.length;
      const p = s.map.paths[0];
      const [x, y] = p.points[0];
      const planned = planPlot(s, x, y + 0.5);
      expect('problem' in planned && typeof planned.problem).toBe('string');
      expect(markPlot(s, x, y + 0.5)).toEqual(expect.any(String));
      expect(s.plots.length).toBe(before);
    } finally {
      plot.candidateCount = was;
    }
  });
});

describe('spotKey', () => {
  it('changes when different nodes block, even with the same blocker count and id sum', () => {
    const rock = (id: number, blocking: boolean) => ({ id, kind: 'stone' as const, x: id, y: id, amount: blocking ? 5 : 0 });
    const bare = (id: number) => ({ id, kind: 'bush' as const, x: id, y: id, amount: 0 });
    const s = bareWorld();
    s.nodes = [rock(1, true), bare(2), bare(3), rock(4, true)];
    const before = spotKey(s);
    // Ids 2 and 3 now block and 1 and 4 do not: still two blockers with ids summing to 5.
    s.nodes = [bare(1), rock(2, true), rock(3, true), bare(4)];
    expect(spotKey(s)).not.toBe(before);
  });
});

describe('woodcutter hut and planted saplings', () => {
  function sapling(s: ReturnType<typeof bareWorld>, id: number, x: number, y: number) {
    s.nodes.push({ id, kind: 'tree', x, y, amount: balance.nodes.tree.matureStock, plantedOn: s.day });
  }

  it('does not count saplings as forest, until they come of age', () => {
    const s = bareWorld();
    unlockAll(s);
    const need = balance.placement.nearForestTrees;
    for (let i = 0; i < need; i++) sapling(s, 9100 + i, 12 + i * 0.3, 10);
    const pose = { x: 12.3, y: 11.5, rot: 0 };
    expect(placementProblem(s, 'woodcutterHut', pose)).toMatch(/forest/);
    s.day += balance.nodes.plant.cuttableYears * 4 * balance.daysPerSeason;
    expect(placementProblem(s, 'woodcutterHut', pose)).toBeNull();
  });

  it('refreshes the remembered spots when saplings come of age', () => {
    const s = bareWorld();
    unlockAll(s);
    for (let i = 0; i < balance.placement.nearForestTrees; i++) sapling(s, 9100 + i, 12 + i * 0.3, 10);
    expect(hasSpot(s, 'woodcutterHut')).toBe(false);
    s.day += balance.nodes.plant.cuttableYears * 4 * balance.daysPerSeason;
    expect(hasSpot(s, 'woodcutterHut')).toBe(true);
  });
});
