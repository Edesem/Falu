import fixtureV5 from './fixtures/save-v5.json';
import { applyCommand } from './commands';
import { pointInPolygon, polygonArea } from './geom';
import { deserialize, serialize } from './save';
import start from './start.json';
import balance from './balance.json';
import { distanceToPaths } from './paths';
import { createFullVillage, createInitialState, type GameState } from './state';
import { advanceDay } from './tick';

describe('save and load', () => {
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
  });

  it('a save made before marriages existed loads with its couples married', () => {
    const s = createFullVillage(3);
    for (const v of s.villagers) delete v.spouseId;
    const loaded = deserialize(JSON.stringify({ format: 'falu-save', version: 1, state: s }));
    expect(loaded).toEqual(createFullVillage(3));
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

  it('a save made before villages had names loads with the default name and a location', () => {
    const s = createFullVillage(3) as Partial<GameState>;
    delete s.villageName;
    delete s.location;
    const loaded = deserialize(JSON.stringify({ format: 'falu-save', version: 1, state: s }));
    expect(loaded.villageName).toBe(start.defaultVillageName);
    expect(loaded.location).toMatch(/^Between .+ and .+$/);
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
    s.day = 110;
    s.families[0].leftOnDay = 100;
    const loaded = deserialize(JSON.stringify({ format: 'falu-save', version: 1, state: s }));
    expect(loaded.families[0].departureTold).toBeUndefined();
  });
});

describe('v5 save fixture', () => {
  const raw = JSON.stringify(fixtureV5);

  it('loads with every node moved to its tile centre (+0.5) and keeps running', () => {
    const old = JSON.parse(raw);
    expect(old.version).toBe(5);
    const loaded = deserialize(raw);
    expect(loaded.nodes.length).toBe(old.state.nodes.length);
    loaded.nodes.forEach((n, i) => {
      expect(n.x).toBe(old.state.nodes[i].x + 0.5);
      expect(n.y).toBe(old.state.nodes[i].y + 0.5);
    });
    for (let i = 0; i < 10; i++) advanceDay(loaded);
    expect(loaded.day).toBe(old.state.day + 10);
  });

  it('writes version 6 and does not shift nodes again on a v6 round trip', () => {
    const loaded = deserialize(raw);
    const json = serialize(loaded);
    expect(JSON.parse(json).version).toBe(6);
    expect(deserialize(json).nodes).toEqual(loaded.nodes);
  });

  it('traces the old pond and clay tiles into polygons that contain every old tile centre', () => {
    const old = JSON.parse(raw);
    const w = old.state.map.width;
    expect(old.state.map.regions).toBeUndefined();
    const loaded = deserialize(raw);
    for (const kind of ['pond', 'clay'] as const) {
      const regions = loaded.map.regions.filter((r) => r.kind === kind);
      expect(regions.length).toBeGreaterThan(0);
      for (const r of regions) expect(polygonArea(r.points)).toBeGreaterThan(0);
      let n = 0;
      old.state.map.tiles.forEach((t: { terrain: string }, i: number) => {
        if (t.terrain !== kind) return;
        n++;
        const c: [number, number] = [(i % w) + 0.5, Math.floor(i / w) + 0.5];
        expect(regions.some((r) => pointInPolygon(c, r.points))).toBe(true);
      });
      expect(n).toBeGreaterThan(0);
    }
  });

  it('keeps the regions on a v6 round trip', () => {
    const loaded = deserialize(raw);
    expect(deserialize(serialize(loaded)).map.regions).toEqual(loaded.map.regions);
  });
});

describe('street tiles become paths', () => {
  const half = balance.paths.width / 2;
  const centre = (tx: number, ty: number): [number, number] => [tx + 0.5, ty + 0.5];

  /** A save from before paths: only street tiles on the map, no `paths`. */
  function oldSave(streets: [number, number][], version = 6): string {
    const s = createInitialState(1);
    for (const t of s.map.tiles) {
      delete t.street;
      delete t.plotId;
      delete t.buildingId;
    }
    s.buildings = [];
    s.plots = [];
    for (const [x, y] of streets) s.map.tiles[y * s.map.width + x].street = true;
    const state = JSON.parse(JSON.stringify(s));
    delete state.map.paths;
    return JSON.stringify({ format: 'falu-save', version, state });
  }

  function expectCovered(loaded: GameState, streets: [number, number][]) {
    for (const [x, y] of streets) {
      const [cx, cy] = centre(x, y);
      expect(distanceToPaths(loaded, cx, cy)).toBeLessThanOrEqual(half);
      expect(loaded.map.tiles[y * loaded.map.width + x].street).toBe(true);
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

  it('turns a T junction into chains that meet at the junction tile', () => {
    const streets = [...row(8, 14, 9), ...column(12, 11, 3)];
    const loaded = deserialize(oldSave(streets));
    expect(loaded.map.paths.length).toBeGreaterThanOrEqual(3);
    const ends = loaded.map.paths.flatMap((p) => [p.points[0], p.points[p.points.length - 1]]);
    expect(ends.filter(([x, y]) => x === 12.5 && y === 14.5).length).toBeGreaterThanOrEqual(3);
    expectCovered(loaded, streets);
  });

  it('turns a lone street tile into a short two-point stub over its centre', () => {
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

  it('covers every street tile centre of the v5 fixture, and a v6 round trip keeps the paths', () => {
    const old = JSON.parse(JSON.stringify(fixtureV5));
    expect(old.state.map.paths).toBeUndefined();
    const w = old.state.map.width;
    const streets: [number, number][] = old.state.map.tiles.flatMap((t: { street?: boolean }, i: number) => (t.street ? [[i % w, Math.floor(i / w)] as [number, number]] : []));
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
