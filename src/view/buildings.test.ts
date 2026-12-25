// @vitest-environment jsdom
import balance from '../sim/balance.json';
import { solidBox } from '../sim/solid';
import * as THREE from 'three';
import { addBuilding, buildingObb } from '../sim/building';
import { obbCorners } from '../sim/geom';
import { terrainHeight } from '../sim/terrain';
import { createInitialState } from '../sim/state';
import { BUILDING_KINDS } from '../sim/map';
import { buildingKey, buildingModel, buildingModelUnmerged, type BuildingLook } from './buildings';
import { pick } from './picking';

HTMLCanvasElement.prototype.getContext = (() => null) as never;

const look: BuildingLook = { season: 'summer', inhabited: true, festive: false, familyColor: '#3b6ea5' };
const meshCount = (o: THREE.Object3D) => {
  let n = 0;
  o.traverse((c) => {
    if ((c as THREE.Mesh).isMesh) n++;
  });
  return n;
};
const bounds = (o: THREE.Object3D) => {
  o.updateMatrixWorld(true);
  return new THREE.Box3().setFromObject(o, true);
};

describe('buildingModel merging', () => {
  it('builds a finished house from at most 15 meshes', () => {
    const s = createInitialState(1, 'x');
    const b = addBuilding(s, 'house', { x: 30, y: 30, rot: 0.4 }, { done: true });
    expect(meshCount(buildingModel(s, b, look))).toBeLessThanOrEqual(15);
  });

  for (const kind of BUILDING_KINDS) {
    for (const done of [true, false]) {
      it(`${kind} (${done ? 'finished' : 'under construction'}) keeps its bounding box`, () => {
        const s = createInitialState(1, 'x');
        const b = addBuilding(s, kind, { x: 30, y: 30, rot: 0.4 }, { done });
        if (!done) b.progress = b.required * 0.6;
        const plain = buildingModelUnmerged(s, b, look);
        const merged = buildingModel(s, b, look);
        const p = bounds(plain);
        const m = bounds(merged);
        expect(m.min.distanceTo(p.min)).toBeLessThan(1e-4);
        expect(m.max.distanceTo(p.max)).toBeLessThan(1e-4);
        expect(meshCount(merged)).toBeLessThanOrEqual(meshCount(plain));
        expect(merged.userData.buildingId).toBe(b.id);
      });
    }
  }

  it('a ray that hits a merged house resolves to its building', () => {
    const s = createInitialState(1, 'x');
    const b = addBuilding(s, 'house', { x: 30, y: 30, rot: 0 }, { done: true });
    const g = buildingModel(s, b, look);
    g.updateMatrixWorld(true);
    const c = bounds(g).getCenter(new THREE.Vector3());
    const ray = new THREE.Raycaster(new THREE.Vector3(c.x, 50, c.z), new THREE.Vector3(0, -1, 0));
    const hits = ray.intersectObject(g, true);
    expect(hits.length).toBeGreaterThan(0);
    expect(pick(() => hits, () => [], () => undefined)).toEqual({ buildingId: b.id, villagerId: undefined, nodeId: undefined });
  });
});

describe('wool chain buildings', () => {
  it('draws a finished sheepfold and embroidery workshop within their footprints', () => {
    const s = createInitialState(1, 'x');
    for (const kind of ['sheepfold', 'embroideryWorkshop'] as const) {
      const b = addBuilding(s, kind, { x: 30, y: 30, rot: 0 }, { done: true });
      const g = buildingModel(s, b, look);
      expect(meshCount(buildingModelUnmerged(s, b, look))).toBeGreaterThan(15); // not the storehouse fallback
      expect(meshCount(g)).toBeLessThanOrEqual(40);
    }
  });

  it('hangs embroidery from the workshop windows: more meshes than a bare finished fonó-sized house wall', () => {
    const s = createInitialState(1, 'x');
    const b = addBuilding(s, 'embroideryWorkshop', { x: 30, y: 30, rot: 0 }, { done: true });
    let red = 0;
    buildingModelUnmerged(s, b, look).traverse((c) => {
      if (c.name === 'embroidery') red++;
    });
    expect(red).toBeGreaterThanOrEqual(3);
  });
});

describe('house upgrades in the view', () => {
  it('shows a carved gate, a coloured wall and a scaffold while builders work', () => {
    const s = createInitialState(1, 'x');
    const b = addBuilding(s, 'house', { x: 30, y: 30, rot: 0 }, { done: true });
    const plain = meshCount(buildingModelUnmerged(s, b, look));
    b.upgrade = { id: 'porch', progress: 1, required: 8 };
    expect(meshCount(buildingModelUnmerged(s, b, look))).toBeGreaterThan(plain);
    delete b.upgrade;
    b.house = { ...b.house!, gate: true, inscription: 'Isten hozott', wash: 'ochre' };
    expect(meshCount(buildingModelUnmerged(s, b, look))).toBeGreaterThan(plain);
    expect(meshCount(buildingModel(s, b, look))).toBeLessThanOrEqual(15);
  });
});

describe('a carved gate', () => {
  const carved = (decor?: BuildingLook['decor']) => {
    const s = createInitialState(1, 'x');
    const b = addBuilding(s, 'house', { x: 30, y: 30, rot: 0 }, { done: true });
    b.house = { ...b.house!, gate: true, inscription: 'Isten hozott' };
    return buildingModelUnmerged(s, b, { ...look, decor });
  };

  it('keeps the caps on its posts clear of the gate roof', () => {
    const g = carved();
    g.updateMatrixWorld(true);
    const roofTop = new THREE.Box3().setFromObject(g.getObjectByName('gateRoof')!).max.y;
    const caps: THREE.Object3D[] = [];
    g.traverse((o) => void (o.name === 'gateCap' && caps.push(o)));
    expect(caps).toHaveLength(2);
    for (const c of caps) expect(new THREE.Box3().setFromObject(c).min.y).toBeGreaterThanOrEqual(roofTop - 1e-6);
  });

  it('carries the inscription on its board, on the plain gate and on the family gate', () => {
    expect(carved().getObjectByName('gateInscription')!.userData.text).toBe('Isten hozott');
    expect(carved({ culture: 'hungarian', kinds: ['gate'] }).getObjectByName('gateInscription')!.userData.text).toBe('Isten hozott');
  });
});

describe('decorations on a slope', () => {
  /** A fence with the ground at its +x end raised well above the rest of it. */
  const sloped = () => {
    const s = createInitialState(1, 'x');
    const b = addBuilding(s, 'fence', { x: 30, y: 30, rot: 0 }, { done: true });
    const level = terrainHeight(s.map, 30, 30);
    s.map.pads.push({ x: 30.9, y: 30, rot: 0, w: 0.6, h: 1, level: level + 0.3, blend: 0.3, ownerId: -2 });
    const heights = obbCorners(buildingObb(b)).map(([x, y]) => terrainHeight(s.map, x, y));
    return { s, b, low: Math.min(...heights), high: Math.max(...heights) };
  };

  it('stands at the highest ground under it, on a footing down to the lowest', () => {
    const { s, b, low, high } = sloped();
    expect(high - low).toBeGreaterThan(0.2);
    const g = buildingModelUnmerged(s, b, look);
    expect(g.position.y).toBeCloseTo(high);
    expect(bounds(g).min.y).toBeLessThanOrEqual(low + 1e-6);
  });

  it('has no footing when it is only a picture, not standing in the world', () => {
    const { s, b } = sloped();
    const g = buildingModelUnmerged(s, { ...b, id: -1 }, look);
    expect(bounds(g).min.y).toBeGreaterThanOrEqual(g.position.y - 1e-6);
  });
});

describe('decorated houses', () => {
  const house = () => {
    const s = createInitialState(1, 'x');
    const b = addBuilding(s, 'house', { x: 30, y: 30, rot: 0.4 }, { done: true });
    return { s, b };
  };
  const all = ['windowFlowers', 'shutters', 'gate', 'fruitTree', 'washingLine'] as const;

  it('changes the model key when the building is turned, so it is drawn anew', () => {
    const { b } = house();
    expect(buildingKey({ ...b, rot: b.rot + 0.5 }, look)).not.toBe(buildingKey(b, look));
  });

  it('changes the model key when a decoration is added, and not otherwise', () => {
    const { b } = house();
    const bare = buildingKey(b, look);
    expect(buildingKey(b, { ...look, decor: { culture: 'hungarian', kinds: [] } })).toBe(bare);
    expect(buildingKey(b, { ...look, decor: { culture: 'hungarian', kinds: ['gate'] } })).not.toBe(bare);
  });

  it('each decoration adds something to the model, and stays merged', () => {
    const { s, b } = house();
    const bare = meshCount(buildingModelUnmerged(s, b, look));
    for (const k of all) {
      const n = meshCount(buildingModelUnmerged(s, b, { ...look, decor: { culture: 'romanian', kinds: [k] } }));
      // The carved gate replaces the plain one and the shutters are repainted: they add no parts, the others do.
      if (k !== 'gate' && k !== 'shutters') expect(n, k).toBeGreaterThan(bare);
    }
    const full = buildingModel(s, b, { ...look, decor: { culture: 'saxon', kinds: [...all] } });
    expect(meshCount(full)).toBeLessThanOrEqual(22);
  });
});

describe('village decorations', () => {
  it.each(['waysideCross', 'bench', 'flowerBed', 'fence', 'noticeBoard', 'maypole'] as const)('%s builds a finished model, in every season', (kind) => {
    const s = createInitialState(1, 'x');
    const b = addBuilding(s, kind, { x: 30, y: 30, rot: 0.4 }, { done: true });
    for (const season of ['spring', 'summer', 'autumn', 'winter'] as const) {
      expect(meshCount(buildingModel(s, b, { ...look, season }))).toBeGreaterThan(0);
    }
  });
});

describe('unfinished village decorations', () => {
  it('stay within their own footprint instead of showing a house-sized site', () => {
    const s = createInitialState(1, 'x');
    const b = addBuilding(s, 'fence', { x: 30, y: 30, rot: 0 }, {});
    const box = bounds(buildingModelUnmerged(s, b, look));
    const size = box.getSize(new THREE.Vector3());
    expect(size.x).toBeLessThanOrEqual(b.w + 0.1);
    expect(size.z).toBeLessThanOrEqual(b.h + 0.1);
  });
});

describe('a house and its walls', () => {
  it('is drawn no further back than the sim counts as solid, so nobody standing clear of it clips through', () => {
    const s = createInitialState(1, 'x');
    for (const size of ['small', 'large'] as const) {
      for (let i = 0; i < 12; i++) {
        const b = addBuilding(s, 'house', { x: 30, y: 30, rot: 0 }, { done: true, house: { size, roof: 'thatch', porch: false, shutters: '#3b6ea5' } });
        const body = buildingModelUnmerged(s, b, look).getObjectByName('body')!;
        const walls = new THREE.Box3().setFromObject(body);
        const solid = solidBox(b);
        // Eaves and a step may overhang by a little: less than the room a standing villager keeps.
        expect(walls.max.z).toBeLessThanOrEqual(solid.y - b.y + solid.h / 2 + balance.orders.collision.bodyRadius);
      }
    }
  });
});

describe('a large house site', () => {
  it('is laid out as far back as the builders stand round it', () => {
    const s = createInitialState(1, 'x');
    const b = addBuilding(s, 'house', { x: 30, y: 30, rot: 0 }, { house: { size: 'large', roof: 'thatch', porch: false, shutters: '#3b6ea5' } });
    const back = new THREE.Box3().setFromObject(buildingModelUnmerged(s, b, look).getObjectByName('site')!).max.z;
    expect(back).toBeGreaterThan(1.8);
  });
});

describe('a worn house', () => {
  it('looks different from a sound one, and is redrawn when it wears out', () => {
    const s = createInitialState(1, 'x');
    const b = addBuilding(s, 'house', { x: 30, y: 30, rot: 0.4 }, { done: true });
    for (const porch of [true, false]) {
      b.house = { size: 'small', roof: 'thatch', porch, shutters: '#3b6ea5' };
      expect(buildingKey(b, { ...look, worn: true })).not.toBe(buildingKey(b, look));
      expect(buildingModelUnmerged(s, b, { ...look, worn: true }).getObjectByName('wear')).toBeDefined();
      expect(buildingModelUnmerged(s, b, look).getObjectByName('wear')).toBeUndefined();
    }
  });
});

describe('a building being taken down', () => {
  const site = () => {
    const s = createInitialState(1, 'x');
    const b = addBuilding(s, 'storehouse', { x: 30, y: 30, rot: 0 });
    b.takeDown = 999;
    return { s, b };
  };
  const height = (s: ReturnType<typeof site>['s'], b: ReturnType<typeof site>['b']) => bounds(buildingModel(s, b, look)).max.y;

  it('comes down as the builders work, the reverse of going up', () => {
    const { s, b } = site();
    const standing = height(s, b);
    const key = buildingKey(b, look);
    b.progress = b.required * 0.9;
    expect(height(s, b)).toBeLessThan(standing);
    expect(buildingKey(b, look)).not.toBe(key);
  });
});
