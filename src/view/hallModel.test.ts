// @vitest-environment jsdom
import { readFileSync } from 'node:fs';
import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { BUILDING_SPECS, type Building } from '../sim/map';
import { TIERS } from '../sim/progression';
import { createInitialState, type GameState } from '../sim/state';
import { buildingKey, buildingModel, buildingModelUnmerged, type BuildingLook } from './buildings';
import { HALL_DOORS, hallKey, hallModel, parseHall, setHallModel, startHall, type HallModel } from './hallModel';
import { ADULT_HEIGHT } from './scale';

HTMLCanvasElement.prototype.getContext = (() => null) as never;

async function modelFromDisk(): Promise<HallModel> {
  const bytes = readFileSync(`${process.cwd()}/public/models/villagehall.glb`);
  const buffer = new Uint8Array(bytes.buffer, bytes.byteOffset, bytes.byteLength).slice().buffer;
  return parseHall((await new GLTFLoader().parseAsync(buffer, '')).scene);
}

const look: BuildingLook = { season: 'summer', inhabited: false, festive: false };
const [W, D] = BUILDING_SPECS.villageHall.size;
const model = await modelFromDisk();

function village(tier: number): { s: GameState; b: Building } {
  const s = createInitialState(1, 'x');
  s.progression.tier = tier;
  return { s, b: s.buildings.find((x) => x.kind === 'villageHall')! };
}
const boundsOf = (tier: number) => {
  const box = new THREE.Box3();
  for (const p of model[tier]) {
    p.geometry.computeBoundingBox();
    box.union(p.geometry.boundingBox!);
  }
  return box;
};
const colours = (g: THREE.Object3D) => {
  const out: string[] = [];
  g.traverse((o) => {
    const m = (o as THREE.Mesh).material as THREE.MeshStandardMaterial | undefined;
    if (m?.color) out.push(m.color.getHexString());
  });
  return out;
};

afterEach(() => setHallModel(undefined));

describe('the village hall file', () => {
  it('holds one building for every tier', () => {
    expect(model).toHaveLength(TIERS.length);
    for (const parts of model) expect(parts.length).toBeGreaterThan(2);
  });

  it('stands on the ground inside its footprint, give or take the eaves', () => {
    TIERS.forEach((_, tier) => {
      const box = boundsOf(tier);
      expect(Math.abs(box.min.y)).toBeLessThan(0.02);
      expect(Math.max(-box.min.x, box.max.x)).toBeLessThan(W / 2 + 0.15);
      expect(Math.max(-box.min.z, box.max.z)).toBeLessThan(D / 2 + 0.15);
    });
  });

  it('grows taller with every tier', () => {
    const heights = TIERS.map((_, tier) => boundsOf(tier).max.y);
    for (let i = 1; i < heights.length; i++) expect(heights[i]).toBeGreaterThan(heights[i - 1]);
  });

  it('has a door a grown-up can walk through at every tier', () => {
    expect(HALL_DOORS).toHaveLength(TIERS.length);
    for (const h of HALL_DOORS) expect(h).toBeGreaterThan(ADULT_HEIGHT * 1.1);
  });

  it('is cheap to draw', () => {
    for (const parts of model) {
      const triangles = parts.reduce((n, p) => n + (p.geometry.index ? p.geometry.index.count : p.geometry.getAttribute('position').count) / 3, 0);
      expect(triangles).toBeGreaterThan(500);
      expect(triangles).toBeLessThan(16000);
    }
  });
});

describe('the hall in the village', () => {
  it('is drawn in code until the model is there, then from the model', () => {
    const { s, b } = village(0);
    expect(buildingModelUnmerged(s, b, look).userData.model).toBeUndefined();
    setHallModel(model);
    expect(hallModel()).toBe(model);
    expect(buildingModelUnmerged(s, b, look).userData.model).toBe('villagehall-0');
  });

  it('looks different at every tier, with and without the model', () => {
    for (const loaded of [undefined, model]) {
      setHallModel(loaded);
      const heights = TIERS.map((_, tier) => {
        const { s, b } = village(tier);
        const g = buildingModel(s, b, look);
        g.position.set(0, 0, 0);
        return new THREE.Box3().setFromObject(g).max.y.toFixed(3);
      });
      expect(new Set(heights).size).toBe(TIERS.length);
    }
  });

  it('is redrawn when the village grows and when the model arrives', () => {
    const keys = new Set<string>();
    for (const loaded of [undefined, model]) {
      setHallModel(loaded);
      for (let tier = 0; tier < TIERS.length; tier++) keys.add(hallKey(tier));
    }
    expect(keys.size).toBe(TIERS.length * 2);
    const { b } = village(0);
    expect(buildingKey(b, look)).toContain('villageHall');
  });

  it('has snow on its roof in winter', () => {
    setHallModel(model);
    for (let tier = 0; tier < TIERS.length; tier++) {
      const { s, b } = village(tier);
      const snow = new THREE.Color('#f4f8fb').getHexString();
      expect(colours(buildingModelUnmerged(s, b, { ...look, season: 'winter' }))).toContain(snow);
      expect(colours(buildingModelUnmerged(s, b, look))).not.toContain(snow);
    }
  });
});

describe('loading', () => {
  it('redraws once the file arrives, and not after the view has closed', async () => {
    const refresh = vi.fn();
    startHall(Promise.resolve(model), refresh);
    await Promise.resolve();
    expect(refresh).toHaveBeenCalledOnce();
    setHallModel(undefined);
    const late = vi.fn();
    startHall(Promise.resolve(model), late)();
    await Promise.resolve();
    expect(late).not.toHaveBeenCalled();
    expect(hallModel()).toBeUndefined();
  });

  it('keeps the plain building when the file cannot be read', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    startHall(Promise.reject(new Error('offline')), () => {});
    await new Promise((r) => setTimeout(r));
    expect(warn).toHaveBeenCalled();
    expect(hallModel()).toBeUndefined();
    warn.mockRestore();
  });
});
