import { REGIONS } from './newGame';
import { BUILDING_SPECS } from './map';
import { terrainHeight } from './terrain';
import fixtureV5 from './fixtures/save-v5.json';
import { applyCommand } from './commands';
import { pointInPolygon, polygonArea } from './geom';
import { deserialize, serialize } from './save';
import start from './start.json';
import balance from './balance.json';
import { distanceToPaths } from './paths';
import { effectiveBuildingCost } from './cultures';
import { isOpenGround } from './world';
import { STREET_HALF } from './legacy';
import { createFullVillage, createInitialState, type GameState } from './state';
import { advanceDay } from './tick';
import { placementProblem, plotBuilt, plotHousePose } from './building';
import { treeTraits } from './treeSpecies';

describe('save and load', () => {
  it('keeps the tree line of the region, and loads a village that has none', () => {
    const s = createInitialState(5, 'T', 'village', { region: REGIONS.indexOf('Mezőség') });
    expect(s.map.treeLine).toBeGreaterThan(1.5);
    expect(deserialize(serialize(s)).map.treeLine).toBe(s.map.treeLine);
    delete s.map.treeLine;
    expect(deserialize(serialize(s)).map.treeLine).toBeUndefined();
  });

  it('keeps a wide path wide, and still narrows the roads of an older save', () => {
    const s = createFullVillage(5);
    s.map.paths[0].width = balance.paths.brush.max;
    expect(deserialize(serialize(s)).map.paths[0].width).toBe(balance.paths.brush.max);
    const old = JSON.parse(serialize(s));
    old.version = 15;
    expect(deserialize(JSON.stringify(old)).map.paths[0].width).toBe(balance.paths.width);
  });

  it('round-trips the whole game state through JSON', () => {
    const s = createFullVillage(5);
    applyCommand(s, { type: 'markPlot', x: 26, y: 12 });
    for (let i = 0; i < 20; i++) advanceDay(s);
    const loaded = deserialize(serialize(s));
    expect(loaded).toEqual(s);
  });

  it('a loaded game carries on exactly like the original', () => {
    const a = createFullVillage(9);
    for (let i = 0; i < 40; i++) advanceDay(a);
    const b = deserialize(serialize(a));
    for (let i = 0; i < 40; i++) {
      advanceDay(a);
      advanceDay(b);
    }
    expect(b).toEqual(a);
  }); // 120 days of the whole daily pipeline: about 3.5 s alone, more on a loaded CI runner

  it('a save made before marriages existed loads with its couples married', () => {
    const s = createFullVillage(3);
    for (const v of s.villagers) delete v.spouseId;
    const loaded = deserialize(JSON.stringify({ format: 'falu-save', version: 1, state: s }));
    expect(loaded.villagers).toEqual(createFullVillage(3).villagers);
  });

  it('a current save where every marriage has ended stays that way on load', () => {
    const s = createFullVillage(3);
    for (const v of s.villagers) delete v.spouseId;
    const loaded = deserialize(serialize(s));
    expect(loaded.villagers.some((v) => v.spouseId !== undefined)).toBe(false);
  });

  it('an old save only marries a woman to a man', () => {
    const s = createFullVillage(3);
    for (const v of s.villagers) delete v.spouseId;
    const szanto = s.families.find((f) => f.surname === 'Szántó')!;
    s.villagers = s.villagers.filter((v) => v.familyId !== szanto.id || !['István', 'Márton'].includes(v.name));
    // Szántó is now Erzsébet and Anna, two women: nobody to marry.
    const loaded = deserialize(JSON.stringify({ format: 'falu-save', version: 1, state: s }));
    const erzsebet = loaded.villagers.find((v) => v.name === 'Erzsébet')!;
    expect(erzsebet.spouseId).toBeUndefined();
  });

  it('a mother left without a husband in an older save loads as widowed', () => {
    const s = createFullVillage();
    const mother = s.villagers.find((v) => v.name === 'Erzsébet')!;
    s.villagers = s.villagers.filter((v) => v.id !== mother.spouseId);
    mother.spouseId = undefined;
    s.villagers.push({ id: s.nextId++, familyId: mother.familyId, name: 'Kati', age: 4, job: 'idle', skills: {}, motherId: mother.id });
    const loaded = deserialize(serialize(s));
    expect(loaded.villagers.find((v) => v.id === mother.id)!.widowed).toBe(true);
    expect(loaded.villagers.find((v) => v.name === 'Anna')!.widowed).toBeUndefined();
  });

  it('a save made before villages had names loads with the default name and a location', () => {
    const s = createFullVillage(3) as Partial<GameState>;
    delete s.villageName;
    delete s.location;
    const loaded = deserialize(JSON.stringify({ format: 'falu-save', version: 1, state: s }));
    expect(loaded.villageName).toBe(start.defaultVillageName);
    expect(REGIONS).toContain(loaded.location);
  });

  it('rejects data that is not a Falu save', () => {
    expect(() => deserialize('{"hello":1}')).toThrow(/save/);
    expect(() => deserialize('not json')).toThrow();
  });
});

describe('old departures', () => {
  it('a version 1 save does not retell departures from long ago', () => {
    const s = createFullVillage(3);
    const f = s.families[0];
    f.leftOnDay = 0;
    s.day = 400;
    const loaded = deserialize(JSON.stringify({ format: 'falu-save', version: 1, state: s }));
    expect(loaded.families[0].departureTold).toBe(true);
  });
});

describe('departures this season', () => {
  it('a version 1 save still tells a departure from earlier this season', () => {
    const s = createFullVillage(3);
    s.day = 3 * balance.daysPerSeason + 5;
    s.families[0].leftOnDay = 3 * balance.daysPerSeason + 2;
    const loaded = deserialize(JSON.stringify({ format: 'falu-save', version: 1, state: s }));
    expect(loaded.families[0].departureTold).toBeUndefined();
  });
});

describe('v5 save fixture', () => {
  const raw = JSON.stringify(fixtureV5);

  it('keeps the location label it was saved with, even an old "Between A and B" one', () => {
    expect(deserialize(raw).location).toBe('Between Szilágyság and Kalotaszeg');
  });

  it('loads with every node moved to its cell centre (+0.5) and keeps running', () => {
    const old = JSON.parse(raw);
    expect(old.version).toBe(5);
    const loaded = deserialize(raw);
    // Those where a neighbouring village now stands are cleared away; every other one is there still.
    const at = (n: { x: number; y: number }) => `${n.x},${n.y}`;
    const left = new Set(loaded.nodes.map(at));
    const moved = (old.state.nodes as { x: number; y: number }[]).map((n) => ({ x: n.x + 0.5, y: n.y + 0.5 }));
    expect(loaded.nodes.map(at)).toEqual(moved.map(at).filter((k) => left.has(k)));
    for (const n of moved) if (!left.has(at(n))) expect(loaded.neighbours.some((v) => Math.hypot(n.x - v.x, n.y - v.y) <= v.radius + balance.neighbours.treeGap)).toBe(true);
    for (let i = 0; i < 10; i++) advanceDay(loaded);
    expect(loaded.day).toBe(old.state.day + 10);
  });

  it('writes the newest version and does not shift nodes again on a v6 round trip', () => {
    const loaded = deserialize(raw);
    const json = serialize(loaded);
    expect(JSON.parse(json).version).toBe(17);
    expect(deserialize(json).nodes).toEqual(loaded.nodes);
  });

  it('traces the old pond and clay cells into polygons that contain every old cell centre', () => {
    const old = JSON.parse(raw);
    const w = old.state.map.width;
    expect(old.state.map.regions).toBeUndefined();
    const loaded = deserialize(raw);
    for (const kind of ['pond', 'clay'] as const) {
      const regions = loaded.map.regions.filter((r) => r.kind === kind);
      expect(regions.length).toBeGreaterThan(0);
      for (const r of regions) expect(polygonArea(r.points)).toBeGreaterThan(0);
      let n = 0;
      const { tiles: oldCells } = old.state.map;
      oldCells.forEach((t: { terrain: string }, i: number) => {
        if (t.terrain !== kind) return;
        n++;
        const c: [number, number] = [(i % w) + 0.5, Math.floor(i / w) + 0.5];
        expect(regions.some((r) => pointInPolygon(c, r.points))).toBe(true);
      });
      expect(n).toBeGreaterThan(0);
    }
  });

  it('drops the old grid once everything that needed it is migrated, and still runs a season', () => {
    const old = JSON.parse(raw);
    expect(old.state.map).toHaveProperty('tiles');
    const loaded = deserialize(raw);
    expect(loaded.map).not.toHaveProperty('tiles');
    expect(JSON.parse(serialize(loaded)).state.map).not.toHaveProperty('tiles');
    for (let i = 0; i < 100; i++) advanceDay(loaded);
    expect(loaded.day).toBe(old.state.day + 100);
  });

  it('keeps the regions on a v6 round trip', () => {
    const loaded = deserialize(raw);
    expect(deserialize(serialize(loaded)).map.regions).toEqual(loaded.map.regions);
  });
});

describe('street cells of the old grid become paths', () => {
  const centre = (tx: number, ty: number): [number, number] => [tx + 0.5, ty + 0.5];

  /** A save from before paths: the old grid of cells with only these street cells marked, and no `paths`. */
  function oldSave(streets: [number, number][], version = 6): string {
    const s = createInitialState(1);
    s.buildings = [];
    s.plots = [];
    const state = JSON.parse(JSON.stringify(s));
    const cells: { terrain: string; street?: boolean }[] = Array.from({ length: s.map.width * s.map.height }, () => ({ terrain: 'meadow' }));
    for (const [x, y] of streets) cells[y * s.map.width + x].street = true;
    state.map.tiles = cells;
    delete state.map.paths;
    return JSON.stringify({ format: 'falu-save', version, state });
  }

  function expectCovered(loaded: GameState, streets: [number, number][]) {
    for (const [x, y] of streets) {
      const [cx, cy] = centre(x, y);
      const off = distanceToPaths(loaded, cx, cy);
      expect(off).toBeLessThanOrEqual(STREET_HALF);
      if (off <= balance.paths.width / 2) expect(isOpenGround(loaded, cx, cy)).toBe(false);
    }
  }

  const row = (x: number, y: number, n: number): [number, number][] => Array.from({ length: n }, (_, i) => [x + i, y]);
  const column = (x: number, y: number, n: number): [number, number][] => Array.from({ length: n }, (_, i) => [x, y + i]);

  it('turns a straight street into one two-point path', () => {
    const streets = row(10, 12, 7);
    const loaded = deserialize(oldSave(streets));
    expect(loaded.map.paths).toHaveLength(1);
    expect(loaded.map.paths[0].points).toEqual([centre(10, 12), centre(16, 12)]);
    expect(loaded.map.paths[0].width).toBe(balance.paths.width);
    expectCovered(loaded, streets);
  });

  it('turns a bent street into one path with a corner', () => {
    const streets = [...row(8, 14, 6), ...column(13, 10, 4)];
    const loaded = deserialize(oldSave(streets));
    expect(loaded.map.paths).toHaveLength(1);
    expect(loaded.map.paths[0].points).toHaveLength(3);
    expectCovered(loaded, streets);
  });

  it('turns a T junction into chains that meet at the junction cell', () => {
    const streets = [...row(8, 14, 9), ...column(12, 11, 3)];
    const loaded = deserialize(oldSave(streets));
    expect(loaded.map.paths.length).toBeGreaterThanOrEqual(3);
    const ends = loaded.map.paths.flatMap((p) => [p.points[0], p.points[p.points.length - 1]]);
    expect(ends.filter(([x, y]) => x === 12.5 && y === 14.5).length).toBeGreaterThanOrEqual(3);
    expectCovered(loaded, streets);
  });

  it('turns a lone street cell into a short two-point stub over its centre', () => {
    const loaded = deserialize(oldSave([[15, 15]]));
    expect(loaded.map.paths).toHaveLength(1);
    expect(loaded.map.paths[0].points).toHaveLength(2);
    expectCovered(loaded, [[15, 15]]);
  });

  it('keeps a street that is a closed loop covered', () => {
    const streets: [number, number][] = [...row(10, 10, 4), ...column(13, 11, 3), ...row(10, 14, 3), ...column(10, 11, 3)];
    const loaded = deserialize(oldSave(streets));
    expect(loaded.map.paths.length).toBeGreaterThanOrEqual(1);
    expectCovered(loaded, streets);
  });

  it('covers every street cell centre of the v5 fixture, and a v6 round trip keeps the paths', () => {
    const old = JSON.parse(JSON.stringify(fixtureV5));
    expect(old.state.map.paths).toBeUndefined();
    const w = old.state.map.width;
    const { tiles: oldCells } = old.state.map;
    const streets: [number, number][] = oldCells.flatMap((t: { street?: boolean }, i: number) => (t.street ? [[i % w, Math.floor(i / w)] as [number, number]] : []));
    expect(streets.length).toBeGreaterThan(0);
    const loaded = deserialize(JSON.stringify(old));
    expect(loaded.map.paths.length).toBeGreaterThanOrEqual(1);
    expectCovered(loaded, streets);
    expect(deserialize(serialize(loaded)).map.paths).toEqual(loaded.map.paths);
  });

  it('also migrates a version 5 save of the same shape', () => {
    const streets = [...row(8, 14, 6), ...column(13, 10, 4)];
    expectCovered(deserialize(oldSave(streets, 5)), streets);
  });

  it('leaves a map with no streets with no paths', () => {
    expect(deserialize(oldSave([])).map.paths).toEqual([]);
  });
});

describe('v5 buildings and plots become free-standing boxes', () => {
  const raw = JSON.stringify(fixtureV5);
  const old = JSON.parse(raw);
  const oldHeight = (x: number, y: number) => old.state.map.heights[y * (old.state.map.width + 1) + x];

  it('moves a building to its centre, with the rotation of the old facing rule', () => {
    const loaded = deserialize(raw);
    const [was] = old.state.buildings;
    const b = loaded.buildings[0];
    expect(b).toMatchObject({ id: was.id, x: was.x + was.w / 2, y: was.y + was.h / 2, w: 1, h: 1, done: true });
    // The house stood on a plot that ran south from its front cell: the old facing was 0.
    expect(Math.abs(b.rot)).toBeLessThan(1e-9);
  });

  it('gives each building one pad at the mean height of its corners', () => {
    const loaded = deserialize(raw);
    // The old house's, and the barn's that every older village is given.
    expect(loaded.map.pads.map((p) => p.ownerId)).toEqual(loaded.buildings.filter((b) => !BUILDING_SPECS[b.kind].decoration).map((b) => b.id));
    const [was] = old.state.buildings;
    const mean = (oldHeight(was.x, was.y) + oldHeight(was.x + 1, was.y) + oldHeight(was.x, was.y + 1) + oldHeight(was.x + 1, was.y + 1)) / 4;
    expect(loaded.map.pads[0]).toMatchObject({ x: was.x + 0.5, y: was.y + 0.5, w: 1, h: 1, ownerId: was.id });
    expect(loaded.map.pads[0].level).toBeCloseTo(mean, 3);
    expect(terrainHeight(loaded.map, was.x + 0.5, was.y + 0.5)).toBeCloseTo(mean, 3);
  });

  it('turns plot cell lists into boxes facing the nearest path', () => {
    const loaded = deserialize(raw);
    expect(loaded.plots).toHaveLength(old.state.plots.length);
    old.state.plots.forEach((was: { id: number; tiles: [number, number][] }, i: number) => {
      const p = loaded.plots[i];
      const [a, b] = [was.tiles[0], was.tiles[1]];
      const dir = [b[0] - a[0], b[1] - a[1]];
      expect(p.id).toBe(was.id);
      expect(p.w).toBe(balance.placement.plot.width);
      // An empty plot is eased back from the path (see below), so it may sit a little deeper than its old cells.
      const dx = p.x - (a[0] + 0.5 + dir[0]);
      const dy = p.y - (a[1] + 0.5 + dir[1]);
      const along = dx * dir[0] + dy * dir[1];
      expect(along).toBeGreaterThanOrEqual(-1e-6);
      expect(along).toBeLessThan(0.6);
      expect(Math.abs(dx * dir[1] - dy * dir[0])).toBeLessThan(1e-6);
      expect(p.h).toBeGreaterThan(2.4);
      expect(p.h).toBeLessThanOrEqual(3);
      // Local +y (the depth) runs away from the path, along the old cell direction.
      expect(-Math.sin(p.rot)).toBeCloseTo(dir[0], 2);
      expect(Math.cos(p.rot)).toBeCloseTo(dir[1], 2);
      expect(loaded.map.paths.map((q) => q.id)).toContain(p.pathId);
    });
  });

  it('gives a building with no plot the old street-facing rotation', () => {
    const copy = JSON.parse(raw);
    const w = copy.state.map.width;
    const { tiles: oldCells } = copy.state.map;
    const street = oldCells.findIndex((t: { street?: boolean }) => t.street);
    const sx = street % w;
    const sy = Math.floor(street / w);
    copy.state.buildings.push({ id: 99, kind: 'gatherersHut', x: sx, y: sy - 1, w: 1, h: 1, required: 15, progress: 15, done: true });
    const loaded = deserialize(JSON.stringify(copy));
    const hut = loaded.buildings.find((b) => b.id === 99)!;
    // The street lies south of the hut, so the old rule turned it half a way round (local -z to the street).
    expect(Math.cos(hut.rot)).toBeCloseTo(-1, 3);
  });

  it('keeps the buildings, pads and plots on a v6 round trip', () => {
    const loaded = deserialize(raw);
    const again = deserialize(serialize(loaded));
    expect(again.buildings).toEqual(loaded.buildings);
    expect(again.map.pads).toEqual(loaded.map.pads);
    expect(again.plots).toEqual(loaded.plots);
  });

  it('lets a migrated game go on: every free plot takes a house', () => {
    const loaded = deserialize(raw);
    const free = loaded.plots.filter((p) => !plotBuilt(loaded, p));
    expect(free.length).toBeGreaterThan(0);
    for (const plot of free) expect(placementProblem(loaded, 'house', plotHousePose(plot, 'house'))).toBeNull();
    Object.assign(loaded.resources, { wood: 999, reed: 999, clay: 999, stone: 999 });
    for (const plot of free) {
      const pose = plotHousePose(plot, 'house');
      const before = loaded.buildings.length;
      expect(applyCommand(loaded, { type: 'placeBuilding', kind: 'house', x: pose.x, y: pose.y, rot: pose.rot })).toBeNull();
      expect(loaded.buildings.length).toBe(before + 1);
    }
  });

  it('keeps the plot that already holds a house around that house', () => {
    const loaded = deserialize(raw);
    const house = loaded.buildings.find((b) => b.kind === 'house')!;
    const plot = loaded.plots.find((p) => plotBuilt(loaded, p))!;
    expect(plot).toBeDefined();
    expect(plotHousePose(plot, 'house')).toEqual({ x: house.x, y: house.y, rot: house.rot });
  });
});

describe('v5 gather orders follow their nodes', () => {
  it("moves a gather task's remembered spot by the same half cell as the nodes", () => {
    const old = JSON.parse(JSON.stringify(fixtureV5));
    const node = old.state.nodes[0];
    const v = old.state.villagers[0];
    v.task = { type: 'gather', nodeId: node.id, kind: node.kind, x: node.x, y: node.y, trip: 0.5, previousJob: 'idle' };
    const loaded = deserialize(JSON.stringify(old));
    const task = loaded.villagers[0].task;
    expect(task).toMatchObject({ type: 'gather', x: node.x + 0.5, y: node.y + 0.5 });
    // Build orders carry no position and are left alone.
    old.state.villagers[0].task = { type: 'build', buildingId: 1, previousJob: 'idle' };
    expect(deserialize(JSON.stringify(old)).villagers[0].task).toEqual({ type: 'build', buildingId: 1, previousJob: 'idle' });
  });
});

describe('v5 unfinished sites remember what they cost', () => {
  it('sets `paid` to the cost at load time, so a later change of cost cannot change the refund', () => {
    const old = JSON.parse(JSON.stringify(fixtureV5));
    const house = old.state.buildings[0];
    old.state.buildings.push({ ...house, id: 9999, kind: 'field', done: false, x: house.x + 5 });
    const loaded = deserialize(JSON.stringify(old));
    const site = loaded.buildings.find((b) => b.id === 9999)!;
    expect(site.done).toBe(false);
    expect(site.paid).toEqual(effectiveBuildingCost(loaded, 'field', site.house));
    expect(Object.keys(site.paid!).length).toBeGreaterThan(0);
    // Finished buildings need no refund record.
    expect(loaded.buildings.find((b) => b.id === house.id)!.paid).toBeUndefined();
  });
});

describe('tree wood migration (v7 to v8)', () => {
  const v7 = (mutate: (s: GameState) => void) => {
    const s = createInitialState(3);
    mutate(s);
    return deserialize(JSON.stringify({ format: 'falu-save', version: 7, state: s }));
  };

  it('scales an old tree up to the current full size (from 30) so a full tree stays full, clears stumps and leaves saplings alone', () => {
    const s = createInitialState(3);
    const trees = s.nodes.filter((n) => n.kind === 'tree');
    const [full, half, stump, sapling] = trees;
    const loaded = v7((st) => {
      const t = st.nodes.filter((n) => n.kind === 'tree');
      t[0].amount = 30;
      t[1].amount = 15;
      t[2].amount = 0;
      t[3].amount = 1;
      t[3].plantedOn = st.day;
    });
    const at = (id: number) => loaded.nodes.find((n) => n.id === id)!;
    expect(at(full.id).amount).toBe(treeTraits(s.map, full).amount);
    expect(at(half.id).amount).toBe(Math.round(treeTraits(s.map, half).amount / 2));
    expect(at(stump.id)).toBeUndefined();
    expect(at(sapling.id).amount).toBe(1);
  });

  it('does not scale again on a current save', () => {
    const s = createInitialState(3);
    const loaded = deserialize(serialize(s));
    expect(loaded.nodes.filter((n) => n.kind === 'tree').map((n) => n.amount)).toEqual(s.nodes.filter((n) => n.kind === 'tree').map((n) => n.amount));
  });
});

describe('a walk under way when the game was saved', () => {
  it('sets out at dawn after loading a save from before the time of day was kept', () => {
    const s = createFullVillage();
    const v = s.villagers[0];
    // Ordered at 0.6 of a day in which people walked 1200 units, over a 40 unit walk.
    v.task = { type: 'go', x: 50, y: 20, fromX: 10, fromY: 20, walked: -18, previousJob: 'idle' };
    const back = deserialize(JSON.stringify({ format: 'falu-save', version: 10, state: s })).villagers[0].task;
    expect(back?.type === 'go' && back.walked).toBe(0);
  });
});
