// @vitest-environment jsdom
import { readFileSync } from 'node:fs';
import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import balance from '../sim/balance.json';
import { addBuilding } from '../sim/building';
import { PORCH_SETBACK } from '../sim/doors';
import { WASH_COLOURS } from '../sim/houseUpgrades';
import type { HouseOptions } from '../sim/map';
import { createInitialState } from '../sim/state';
import { buildingKey, buildingModel, buildingModelUnmerged, HOUSE_SCALE, type BuildingLook } from './buildings';
import { addLongHouse, LARGE_HOUSE_EXTRA, LONG_HOUSE, loadLongHouse, longHouseSpot, longHouseModel, parseLongHouse, setLongHouseModel, startLongHouse, thatchShade, usesLongHouse, type LongHouseModel } from './longHouse';
import { texture } from './materials';
import { ADULT_HEIGHT } from './scale';

HTMLCanvasElement.prototype.getContext = (() => null) as never;

async function modelFromDisk(): Promise<LongHouseModel> {
  // Tests run from the repository root. (Under jsdom import.meta.url is not a file location.)
  const bytes = readFileSync(`${process.cwd()}/public/models/longhouse.glb`);
  // Copied into an ArrayBuffer of this realm: under jsdom GLTFLoader does not recognise Node's.
  const buffer = new Uint8Array(bytes.buffer, bytes.byteOffset, bytes.byteLength).slice().buffer;
  const gltf = await new GLTFLoader().parseAsync(buffer, '');
  return parseLongHouse(gltf.scene);
}

/** How far behind a house's middle its plot ends. */
const BACK_FENCE = balance.map.plotDepth - 0.5;

const look: BuildingLook = { season: 'summer', inhabited: true, festive: false };
const THATCHED_PORCH: Partial<HouseOptions> = { roof: 'thatch', porch: true };

function houseWith(options: Partial<HouseOptions>) {
  const s = createInitialState(1, 'x');
  const b = addBuilding(s, 'house', { x: 30, y: 30, rot: 0.4 }, { done: true });
  b.house = { ...b.house!, ...options };
  return { s, b };
}

const meshes = (o: THREE.Object3D) => {
  const out: THREE.Mesh[] = [];
  o.traverse((c) => {
    if ((c as THREE.Mesh).isMesh) out.push(c as THREE.Mesh);
  });
  return out;
};
const hasColour = (o: THREE.Object3D, hex: string) =>
  meshes(o).some((m) => (m.material as THREE.MeshStandardMaterial).color?.getHexString() === new THREE.Color(hex).getHexString());

afterEach(() => setLongHouseModel(undefined));

describe('which houses are long houses', () => {
  it('are the ones with a porch and a thatched roof', () => {
    expect(usesLongHouse({ size: 'small', roof: 'thatch', porch: true, shutters: '#3b6ea5' })).toBe(true);
    expect(usesLongHouse({ size: 'large', roof: 'thatch', porch: true, shutters: '#3b6ea5' })).toBe(true);
  });

  it('are not houses without a porch, with a shingle roof, or with no options', () => {
    expect(usesLongHouse({ size: 'small', roof: 'thatch', porch: false, shutters: '#3b6ea5' })).toBe(false);
    expect(usesLongHouse({ size: 'small', roof: 'shingle', porch: true, shutters: '#3b6ea5' })).toBe(false);
    expect(usesLongHouse(undefined)).toBe(false);
  });
});

describe('a large house’s roof', () => {
  it('carries the pole at the back of the ridge to the ridge’s new end', async () => {
    const model = await modelFromDisk();
    const wood = model.parts.find((p) => p.name === 'darkwood')!.geometry.getAttribute('position');
    const holder = new THREE.Group();
    const built = addLongHouse(holder, { ...model, parts: model.parts.filter((p) => p.name === 'darkwood') }, { darkwood: new THREE.MeshBasicMaterial() }, true);
    const large = (built.children[0] as THREE.Mesh).geometry.getAttribute('position');
    let poles = 0;
    for (let i = 0; i < wood.count; i++) {
      if (wood.getY(i) < 0.6 || wood.getZ(i) < 0.1) continue;
      poles++;
      expect(large.getZ(i) - wood.getZ(i)).toBeCloseTo(LARGE_HOUSE_EXTRA);
    }
    expect(poles).toBeGreaterThan(0);
  });

  it('only has its ridge longer: the back slope keeps its shape', async () => {
    const model = await modelFromDisk();
    const thatch = model.parts.find((p) => p.name === 'thatch')!.geometry.getAttribute('position');
    const holder = new THREE.Group();
    const material = new THREE.MeshBasicMaterial();
    const built = addLongHouse(holder, { ...model, parts: model.parts.filter((p) => p.name === 'thatch') }, { thatch: material }, true);
    const large = (built.children[0] as THREE.Mesh).geometry.getAttribute('position');
    for (let i = 0; i < thatch.count; i++) {
      // Everything of the back slope, from the ridge's end on, moves back together; the front hip stays.
      if (thatch.getZ(i) >= 0.15) expect(large.getZ(i) - thatch.getZ(i)).toBeCloseTo(LARGE_HOUSE_EXTRA);
      if (thatch.getZ(i) <= -0.05) expect(large.getZ(i)).toBeCloseTo(thatch.getZ(i));
    }
  });
});

describe('reading the model file', () => {
  it('gives one geometry per material, the chimney smoke spot and the windows with the wall they are in', async () => {
    const model = await modelFromDisk();
    const names = model.parts.map((p) => p.name);
    for (const n of ['plaster', 'plinth', 'thatch', 'darkwood', 'wood', 'glass', 'shutters', 'stone']) expect(names).toContain(n);
    expect(model.smoke.y).toBeGreaterThan(0.4);
    expect(model.windows.filter((w) => w.face === 'front')).toHaveLength(2);
    expect(model.windows.filter((w) => w.face === 'right')).toHaveLength(2);
    expect(model.windows.filter((w) => w.face === 'left')).toHaveLength(3);
  });
});

describe('the numbers the game keeps about the model', () => {
  it('match the walls in the file, so the scaffold, the yard and the plot offset sit right', async () => {
    const model = await modelFromDisk();
    const plinth = model.parts.find((p) => p.name === 'plinth')!.geometry;
    plinth.computeBoundingBox();
    const size = plinth.boundingBox!.getSize(new THREE.Vector3());
    // The plinth (the foundation, plus the chimney's small cap) is the walls plus 8 mm all round.
    expect(size.x).toBeCloseTo(LONG_HOUSE.hw * 2 + 0.016, 2);
    expect(size.z).toBeCloseTo(LONG_HOUSE.length + 0.016, 2);
  });

  it('take the wall height from the file, so the scaffold follows the model', async () => {
    const model = await modelFromDisk();
    // The walls' top corners: the highest plaster where the long walls meet the gables (a little low, for the bevel).
    const at = model.parts.find((p) => p.name === 'plaster')!.geometry.getAttribute('position');
    let top = 0;
    for (let i = 0; i < at.count; i++) {
      if (Math.abs(at.getX(i)) > LONG_HOUSE.hw - 0.01 && Math.abs(at.getZ(i)) > LONG_HOUSE.length / 2 - 0.01) top = Math.max(top, at.getY(i));
    }
    expect(model.wallH).toBeGreaterThanOrEqual(top);
    expect(model.wallH).toBeLessThan(top + 0.006);
  });

  it('give a grown-up a door to walk through, in every door leaf of the file', async () => {
    const model = await modelFromDisk();
    // Only the doors are made of the plain wood. Each leaf is found by where it is along the wall.
    const at = model.parts.find((p) => p.name === 'wood')!.geometry.getAttribute('position');
    const corners = Array.from({ length: at.count }, (_, i) => ({ y: at.getY(i), z: at.getZ(i) })).sort((a, b) => a.z - b.z);
    const leaves: number[][] = [];
    corners.forEach((c, i) => {
      if (i === 0 || c.z - corners[i - 1].z > 0.1) leaves.push([]);
      leaves[leaves.length - 1].push(c.y);
    });
    expect(leaves).toHaveLength(2);
    for (const ys of leaves) expect((Math.max(...ys) - Math.min(...ys)) * HOUSE_SCALE).toBeGreaterThan(ADULT_HEIGHT * 1.1);
  });
});

describe('the walls are textured like a plain house', () => {
  it('with texture coordinates that repeat at the size of a house wall', async () => {
    const model = await modelFromDisk();
    for (const name of ['plaster', 'plinth', 'stone']) {
      const uv = model.parts.find((p) => p.name === name)!.geometry.getAttribute('uv');
      expect(uv, name).toBeDefined();
      const u = Array.from({ length: uv.count }, (_, i) => uv.getX(i));
      expect(Math.max(...u) - Math.min(...u), name).toBeGreaterThan(0.8);
    }
  });

  it('in the plaster and stone textures the plain house uses', async () => {
    HTMLCanvasElement.prototype.getContext = (() => null) as never;
    setLongHouseModel(await modelFromDisk());
    const { s, b } = houseWith(THATCHED_PORCH);
    const maps = new Set(meshes(buildingModelUnmerged(s, b, look).getObjectByName('body')!).map((m) => (m.material as THREE.MeshStandardMaterial).map));
    expect(maps).toContain(texture('plaster'));
    expect(maps).toContain(texture('stone'));
  });
});

describe('the roof shade', () => {
  it('uses the whole range of house roof tints, none of them clamped to the same shade', () => {
    expect(thatchShade(0.85)).toBeLessThan(thatchShade(1)); // 0.85 and 1.1 are the ends of houseVariety's roofTint
    expect(thatchShade(1)).toBeLessThan(thatchShade(1.1));
    expect(thatchShade(1.1)).toBe(1);
    expect(thatchShade(1.02)).not.toBe(thatchShade(1.09));
  });
});

describe('a house built from the model', () => {
  it('stays the plain house until the model has loaded', () => {
    const { s, b } = houseWith(THATCHED_PORCH);
    expect(longHouseModel()).toBeUndefined();
    expect(buildingModelUnmerged(s, b, look).userData.model).toBeUndefined();
  });

  it('uses the model for a thatched house with a porch, and only for that', async () => {
    setLongHouseModel(await modelFromDisk());
    const yes = houseWith(THATCHED_PORCH);
    expect(buildingModelUnmerged(yes.s, yes.b, look).userData.model).toBe('longhouse');
    for (const other of [{ porch: false }, { roof: 'shingle' as const }]) {
      const no = houseWith({ ...THATCHED_PORCH, ...other });
      expect(buildingModelUnmerged(no.s, no.b, look).userData.model).toBeUndefined();
    }
  });

  it('is redrawn once the model arrives: the building key changes', async () => {
    const { b } = houseWith(THATCHED_PORCH);
    const before = buildingKey(b, look);
    setLongHouseModel(await modelFromDisk());
    expect(buildingKey(b, look)).not.toBe(before);
  });

  it('takes the wash colour for its walls and the shutter colour for its shutters', async () => {
    setLongHouseModel(await modelFromDisk());
    const { s, b } = houseWith({ ...THATCHED_PORCH, wash: 'ochre', shutters: '#a83a32' });
    const g = buildingModelUnmerged(s, b, look);
    expect(hasColour(g, WASH_COLOURS.ochre)).toBe(true);
    expect(hasColour(g, '#a83a32')).toBe(true);
  });

  it('lets chimney smoke rise above its roof only while a family lives there', async () => {
    setLongHouseModel(await modelFromDisk());
    const { s, b } = houseWith(THATCHED_PORCH);
    const lived = buildingModelUnmerged(s, b, look);
    expect((lived.userData.smoke as THREE.Vector3).y).toBeGreaterThan(0.6);
    expect(buildingModelUnmerged(s, b, { ...look, inhabited: false }).userData.smoke).toBeUndefined();
  });

  it('shows the thatch in summer and snow on the roof in winter', async () => {
    setLongHouseModel(await modelFromDisk());
    const { s, b } = houseWith(THATCHED_PORCH);
    const vertexColoured = (o: THREE.Object3D) => meshes(o).some((m) => (m.material as THREE.MeshStandardMaterial).vertexColors === true);
    expect(vertexColoured(buildingModelUnmerged(s, b, look))).toBe(true);
    const winter = buildingModelUnmerged(s, b, { ...look, season: 'winter' });
    expect(vertexColoured(winter)).toBe(false);
    expect(hasColour(winter, '#f4f8fb')).toBe(true);
  });

  it('hangs flower boxes under its windows when the family has added window flowers', async () => {
    setLongHouseModel(await modelFromDisk());
    const { s, b } = houseWith(THATCHED_PORCH);
    const bare = meshes(buildingModelUnmerged(s, b, look)).length;
    const flowers = meshes(buildingModelUnmerged(s, b, { ...look, decor: { culture: 'hungarian', kinds: ['windowFlowers'] } })).length;
    expect(flowers).toBeGreaterThan(bare + 4);
  });

  it('shows the builders\' scaffold while an upgrade is pending', async () => {
    setLongHouseModel(await modelFromDisk());
    const { s, b } = houseWith(THATCHED_PORCH);
    const before = meshes(buildingModelUnmerged(s, b, look)).length;
    b.upgrade = { id: 'whitewash', progress: 1, required: 6 };
    expect(meshes(buildingModelUnmerged(s, b, look)).length).toBeGreaterThan(before);
  });

  it('stretches the model for a large house', async () => {
    setLongHouseModel(await modelFromDisk());
    const width = (size: 'small' | 'large') => {
      const { s, b } = houseWith({ ...THATCHED_PORCH, size });
      b.rot = 0;
      const g = buildingModelUnmerged(s, b, look);
      g.updateMatrixWorld(true);
      const holder = g.children[0].children[0] as THREE.Group; // body > the model's holder
      return holder.scale.x;
    };
    expect(width('large')).toBeGreaterThan(width('small'));
  });

  it('leaves the yard door its own size on a large house', async () => {
    const model = await modelFromDisk();
    const doorLength = (large: boolean) => {
      const style = Object.fromEntries(model.parts.map((p) => [p.name, new THREE.MeshStandardMaterial({ name: p.name })]));
      const holder = addLongHouse(new THREE.Group(), model, style, large);
      const zs: number[] = [];
      for (const m of meshes(holder)) {
        if ((m.material as THREE.Material).name !== 'wood') continue;
        const at = m.geometry.getAttribute('position');
        for (let i = 0; i < at.count; i++) if (at.getX(i) > LONG_HOUSE.hw - 0.01 && at.getY(i) < 0.36 && at.getZ(i) > 0.2) zs.push(at.getZ(i));
      }
      return Math.max(...zs) - Math.min(...zs);
    };
    expect(doorLength(true)).toBeCloseTo(doorLength(false));
  });

  it('gives the long side walls of a large house windows towards the back', async () => {
    const model = await modelFromDisk();
    for (const modelled of [true, false]) {
      setLongHouseModel(modelled ? model : undefined);
      const { s, b } = houseWith({ ...THATCHED_PORCH, size: 'large', roof: modelled ? 'thatch' : 'shingle' });
      b.rot = 0;
      const body = buildingModelUnmerged(s, b, look).getObjectByName('body')!;
      const windows = body.children.filter((c) => c.name === 'window');
      for (const side of [-1, 1]) {
        const back = windows.filter((w) => Math.sign(w.position.x) === side && w.position.z > 0.35);
        expect(back.length, `${modelled ? 'model' : 'plain'} side ${side}`).toBeGreaterThan(0);
      }
    }
  });

  it('runs a large house back through its plot, the model and the plain house alike', async () => {
    // Plot-local z: the plot's front is at -0.5 and it is `plotDepth` deep.
    const back = balance.map.plotDepth - 0.5;
    const extent = (options: Partial<HouseOptions>) => {
      const { s, b } = houseWith(options);
      b.rot = 0;
      const g = buildingModel(s, b, look);
      g.updateMatrixWorld(true);
      const box = new THREE.Box3().setFromObject(g, true);
      return { min: box.min.z - g.position.z, max: box.max.z - g.position.z };
    };
    setLongHouseModel(await modelFromDisk());
    const modelled = [extent({ ...THATCHED_PORCH, size: 'small' }), extent({ ...THATCHED_PORCH, size: 'large' })];
    setLongHouseModel(undefined);
    const plain = [extent({ ...THATCHED_PORCH, roof: 'shingle', size: 'small' }), extent({ ...THATCHED_PORCH, roof: 'shingle', size: 'large' })];
    for (const [small, large] of [modelled, plain]) {
      expect(large.max).toBeGreaterThan(back - 0.45);
      expect(large.max).toBeLessThan(back); // still inside the plot (the well and washing line stand in the strip behind)
      expect(large.min).toBeGreaterThan(small.min - 0.1); // it still stands at the street, and grows backwards
    }
  });

  it('moves the markers behind the cut back with a large house and leaves the front ones', () => {
    const front = new THREE.Vector3(0, 0.2, -0.43);
    const back = new THREE.Vector3(0, 0.25, 0.43);
    expect(longHouseSpot(back, true).z - longHouseSpot(back, false).z).toBeCloseTo(LARGE_HOUSE_EXTRA);
    expect(longHouseSpot(front, true).z).toBeCloseTo(longHouseSpot(front, false).z);
  });

  it('keeps the yard well clear of a large house', () => {
    const wellZ = (size: 'small' | 'large') => {
      const { s, b } = houseWith({ ...THATCHED_PORCH, roof: 'shingle', size });
      b.id = 0;
      for (let id = 0; id < 40; id++) {
        b.id = id;
        const g = buildingModelUnmerged(s, b, look);
        const well = g.getObjectByName('yardWell');
        if (well) return well.position.z;
      }
      return undefined;
    };
    const z = wellZ('large');
    expect(z, 'no house id gave a well').toBeDefined();
    expect(z!).toBeGreaterThan(1.9);
  });

  it('leaves the key of a house that does not use the model alone, so it is not redrawn when the model arrives', async () => {
    const { b } = houseWith({ ...THATCHED_PORCH, porch: false });
    const before = buildingKey(b, look);
    setLongHouseModel(await modelFromDisk());
    expect(buildingKey(b, look)).toBe(before);
  });

  it.each([false, true])('keeps a family’s washing line and its building site where the house will stand (model: %s)', async (loaded) => {
    if (loaded) setLongHouseModel(await modelFromDisk());
    const { s, b } = houseWith({ ...THATCHED_PORCH, size: 'large' });
    b.rot = 0;
    const washed: BuildingLook = { ...look, decor: { culture: 'hungarian', kinds: ['washingLine'] } };
    const g = buildingModelUnmerged(s, b, washed);
    g.updateMatrixWorld(true);
    const line = g.getObjectByName('washingLine')!;
    expect(new THREE.Box3().setFromObject(line, true).max.z - b.y).toBeLessThan(BACK_FENCE);
    const site = buildingModelUnmerged(s, { ...b, done: false, progress: 0 }, look).getObjectByName('site')!;
    // Laid out from the same street front as the finished house (a large house's site is 1.72 long).
    expect(site.position.z - (1.72 * HOUSE_SCALE) / 2).toBeCloseTo(-0.4 + PORCH_SETBACK, 3);
  });

  it('digs no yard well behind a large one, which would stand in its roof or over the back fence', () => {
    for (let seed = 1; seed <= 12; seed++) {
      const s = createInitialState(seed, 'x');
      const b = addBuilding(s, 'house', { x: 30, y: 30, rot: 0 }, { done: true });
      b.house = { ...b.house!, ...THATCHED_PORCH, size: 'large' };
      expect(buildingModelUnmerged(s, b, look).getObjectByName('yardWell')).toBeUndefined();
    }
  });

  it('is built from few meshes and reaches no further out than the plain house with a porch', async () => {
    const reach = (options: Partial<HouseOptions>) => {
      const { s, b } = houseWith(options);
      b.rot = 0;
      const g = buildingModel(s, b, look);
      g.updateMatrixWorld(true);
      return { b, meshes: meshes(g).length, box: new THREE.Box3().setFromObject(g, true) };
    };
    for (const size of ['small', 'large'] as const) {
      const plain = reach({ ...THATCHED_PORCH, roof: 'shingle', size }); // a porch house still built in code
      setLongHouseModel(await modelFromDisk());
      const long = reach({ ...THATCHED_PORCH, size });
      setLongHouseModel(undefined);
      expect(long.meshes).toBeLessThanOrEqual(30);
      expect(long.box.min.z).toBeGreaterThan(plain.box.min.z - 0.06);
      // It stands further from the street (`PORCH_SETBACK`), and still short of the plot's back fence.
      // Its back hip overhangs as far as its sides, further than a plain house's.
      expect(long.box.max.z).toBeLessThan(plain.box.max.z + PORCH_SETBACK + 0.2);
      expect(long.box.max.z - long.b.y).toBeLessThan(BACK_FENCE);
      expect(long.box.min.x).toBeGreaterThan(plain.box.min.x - 0.06);
      expect(long.box.max.x).toBeLessThan(plain.box.max.x + 0.06);
    }
  });
});

describe('loading the model', () => {
  const settle = () => new Promise((resolve) => setTimeout(resolve));

  it('tries again after a failed load instead of keeping the failure', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const first = loadLongHouse();
    await first.catch(() => {}); // there is no server here, so the file cannot be fetched
    expect(loadLongHouse()).not.toBe(first);
    warn.mockRestore();
  });

  it('keeps the model and asks for a redraw when it arrives', async () => {
    const model = await modelFromDisk();
    const refresh = vi.fn();
    startLongHouse(Promise.resolve(model), refresh);
    await settle();
    expect(longHouseModel()).toBe(model);
    expect(refresh).toHaveBeenCalledTimes(1);
  });

  it('does nothing when the view closed before it arrived', async () => {
    const model = await modelFromDisk();
    const refresh = vi.fn();
    const stop = startLongHouse(Promise.resolve(model), refresh);
    stop();
    await settle();
    expect(longHouseModel()).toBeUndefined();
    expect(refresh).not.toHaveBeenCalled();
  });

  it('keeps the plain houses, and says so, when the file does not load', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const refresh = vi.fn();
    startLongHouse(Promise.reject(new Error('404')), refresh);
    await settle();
    expect(longHouseModel()).toBeUndefined();
    expect(refresh).not.toHaveBeenCalled();
    expect(warn).toHaveBeenCalled();
    warn.mockRestore();
  });
});

describe('the wear on a worn house', () => {
  /** World boxes of the wear's plaster patches and boards, and of every window, with the house unrotated. */
  async function boxes(options: Partial<HouseOptions>, loaded: boolean) {
    if (loaded) setLongHouseModel(await modelFromDisk());
    const { s, b } = houseWith(options);
    b.rot = 0;
    const g = buildingModelUnmerged(s, b, { ...look, worn: true });
    g.updateMatrixWorld(true);
    const box = (o: THREE.Object3D) => new THREE.Box3().setFromObject(o, true);
    const windows: THREE.Box3[] = [];
    g.traverse((o) => {
      if (o.name === 'window') windows.push(box(o));
    });
    const wear = g.getObjectByName('wear')!;
    return { g, windows, patches: wear.children.filter((c) => c.name === 'patch').map(box), boards: wear.children.filter((c) => c.name === 'board').map(box) };
  }

  it('keeps the fallen plaster clear of the windows', async () => {
    for (const size of ['small', 'large'] as const) {
      const code = await boxes({ size, porch: false }, false);
      for (const p of code.patches) for (const w of code.windows) expect(p.intersectsBox(w)).toBe(false);
      // The model's windows are its `glass` mesh; the patches must stay under its sills.
      const model = await boxes({ size, porch: true }, true);
      const sill = Math.min(...longHouseModel()!.windows.map((w) => longHouseSpot(w.position, size === 'large').y)) - 0.075;
      const ground = new THREE.Box3().setFromObject(model.g.getObjectByName('body')!, true).min.y;
      for (const p of model.patches) expect(p.max.y - ground).toBeLessThanOrEqual(sill * HOUSE_SCALE);
      setLongHouseModel(undefined);
    }
  });

  it('nails the boards and patches to the model’s front wall, not in front of it', async () => {
    const { g, patches, boards } = await boxes(THATCHED_PORCH, true);
    const body = g.getObjectByName('body')!;
    const wall = body.position.z + (-LONG_HOUSE.length / 2 + LONG_HOUSE.shiftZ) * HOUSE_SCALE;
    const front = [...patches, ...boards].filter((p) => p.max.x - p.min.x > p.max.z - p.min.z);
    expect(front.length).toBeGreaterThan(2);
    for (const p of front) expect(wall - p.max.z).toBeLessThan(0.02 * HOUSE_SCALE);
  });
});

describe('the plaster patches of a worn house built in code', () => {
  it('show above the stone plinth', () => {
    const { s, b } = houseWith({ porch: false });
    b.rot = 0;
    const g = buildingModelUnmerged(s, b, { ...look, worn: true });
    g.updateMatrixWorld(true);
    const body = g.getObjectByName('body')!;
    const patches = g.getObjectByName('wear')!.children.filter((c) => c.name === 'patch');
    expect(patches.length).toBe(4);
    for (const p of patches) expect(new THREE.Box3().setFromObject(p, true).min.y - body.getWorldPosition(new THREE.Vector3()).y).toBeGreaterThanOrEqual(0.07 * HOUSE_SCALE - 1e-6);
  });
});
