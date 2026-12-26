import { terrainHeight } from '../sim/terrain';
import { obbCorners } from '../sim/geom';
// @vitest-environment jsdom
import * as THREE from 'three';
import { createInitialState } from '../sim/state';
import { isShared } from './materials';
import { OVERLAY_LAYER } from './aoLayer';
import { buildingModelUnmerged, fonoGlass } from './buildings';
import { buildGhost, disposeGhost, ghostKey, ghostPose, GHOST_OPACITY, GHOST_ORDER, ghostSize } from './buildingGhost';

function meshes(root: THREE.Object3D): THREE.Mesh[] {
  const out: THREE.Mesh[] = [];
  root.traverse((o) => {
    if ((o as THREE.Mesh).isMesh) out.push(o as THREE.Mesh);
  });
  return out;
}

describe('buildGhost', () => {
  const s = createInitialState(1, 'Test');

  it('draws the real building model, with something to see', () => {
    expect(meshes(buildGhost(s, 'storehouse')).length).toBeGreaterThan(0);
  });

  it('makes every surface see-through, so the ground and neighbours show behind it', () => {
    for (const m of meshes(buildGhost(s, 'house'))) {
      for (const mat of Array.isArray(m.material) ? m.material : [m.material]) {
        expect(mat.transparent).toBe(true);
        expect(mat.opacity).toBeLessThanOrEqual(GHOST_OPACITY);
        expect(mat.depthWrite).toBe(false);
      }
    }
  });

  it('is drawn after the water, which would hide a bridge being set out over it', () => {
    for (const m of meshes(buildGhost(s, 'bridge'))) expect(m.renderOrder).toBe(GHOST_ORDER);
    expect(GHOST_ORDER).toBeGreaterThan(0);
  });

  it('is drawn on the overlay layer and cannot be picked or cast shadows', () => {
    for (const m of meshes(buildGhost(s, 'house'))) {
      expect(m.layers.isEnabled(OVERLAY_LAYER)).toBe(true);
      expect(m.layers.isEnabled(0)).toBe(false);
      expect(m.castShadow).toBe(false);
    }
  });

  it('does not change the materials the real buildings share', () => {
    const real = buildingModelUnmerged(s, { id: -1, kind: 'house', x: 0, y: 0, rot: 0, w: 1, h: 1, required: 1, progress: 1, done: true }, { season: 'summer', inhabited: false, festive: false });
    const sharedBefore = meshes(real).map((m) => m.material);
    buildGhost(s, 'house');
    const again = buildingModelUnmerged(s, { id: -1, kind: 'house', x: 0, y: 0, rot: 0, w: 1, h: 1, required: 1, progress: 1, done: true }, { season: 'summer', inhabited: false, festive: false });
    for (const m of [...sharedBefore, ...meshes(again).map((x) => x.material)]) {
      for (const mat of Array.isArray(m) ? m : [m]) expect(mat.transparent && mat.opacity < 1).toBe(false);
    }
  });
});

describe('ghost materials', () => {
  const s = createInitialState(1, 'Test');
  const materialsOf = (g: THREE.Object3D) => meshes(g).flatMap((m) => m.material);

  it('are made once and reused by the next ghost, so its shaders are not built again', () => {
    const first = buildGhost(s, 'house');
    const before = materialsOf(first);
    disposeGhost(first);
    expect(materialsOf(buildGhost(s, 'house'))).toEqual(before);
    materialsOf(buildGhost(s, 'house')).forEach((m, i) => expect(m).toBe(before[i]));
  });

  it('are drawn in one pass: three flips and re-checks a two-pass material on every frame', () => {
    for (const m of materialsOf(buildGhost(s, 'house'))) expect(m.forceSinglePass).toBe(true);
  });

  it('follow the window glow of the moment, though they are kept', () => {
    const glow = fonoGlass.emissiveIntensity;
    try {
      const glowing = () => materialsOf(buildGhost(s, 'spinningHouse')).filter((m) => (m as THREE.MeshStandardMaterial).emissive?.equals(fonoGlass.emissive)) as THREE.MeshStandardMaterial[];
      fonoGlass.emissiveIntensity = 0;
      glowing();
      fonoGlass.emissiveIntensity = 2;
      const lit = glowing();
      expect(lit.length).toBeGreaterThan(0);
      for (const m of lit) expect(m.emissiveIntensity).toBe(2);
    } finally {
      fonoGlass.emissiveIntensity = glow;
    }
  });
});

describe('the ghost of a church being moved', () => {
  const s = createInitialState(1, 'Test');
  const top = (g: THREE.Object3D) => new THREE.Box3().setFromObject(g, true).max.y;

  it('shows the tower it has', () => {
    const plain = top(buildGhost(s, 'reformedChurch'));
    expect(top(buildGhost(s, 'reformedChurch', undefined, { progress: 2400, builtOn: 3 }))).toBeGreaterThan(plain + 0.5);
  });

  it('is made anew for another tower', () => {
    const key = (tower?: { progress: number; builtOn?: number }) => ghostKey('reformedChurch', undefined, 'summer', undefined, tower);
    expect(new Set([undefined, { progress: 100 }, { progress: 1500 }, { progress: 2400, builtOn: 3 }].map(key)).size).toBe(4);
  });
});

describe('disposeGhost', () => {
  it('leaves the shared cached geometry and the kept materials alone', () => {
    const s = createInitialState(1, 'Test');
    const g = buildGhost(s, 'house');
    const all = meshes(g);
    const geoSpies = all.map((m) => vi.spyOn(m.geometry, 'dispose'));
    const matSpies = all.flatMap((m) => (Array.isArray(m.material) ? m.material : [m.material]).map((x) => vi.spyOn(x, 'dispose')));
    disposeGhost(g);
    all.forEach((m, i) => expect(geoSpies[i]).toHaveBeenCalledTimes(isShared(m.geometry) ? 0 : 1));
    matSpies.forEach((sp) => expect(sp).not.toHaveBeenCalled());
  });
});

describe('ghostKey', () => {
  it('tells a sign apart by what is written on it and its tier look', () => {
    const key = (name: string, tier: number) => ghostKey('villageSign', undefined, 'summer', { name, tier });
    expect(key('Falu', 0)).not.toBe(key('Újfalu', 0));
    expect(key('Falu', 0)).not.toBe(key('Falu', 1));
  });

  it('changes with the season, so the ghost follows the look of the village', () => {
    expect(ghostKey('house', undefined, 'summer')).not.toBe(ghostKey('house', undefined, 'winter'));
  });

  it('differs for another kind, or for a house with other options', () => {
    expect(ghostKey('storehouse', undefined, 'summer')).not.toBe(ghostKey('field', undefined, 'summer'));
    expect(ghostKey('house', { size: 'small', roof: 'thatch', porch: false, shutters: '#fff' }, 'summer')).not.toBe(ghostKey('house', { size: 'large', roof: 'thatch', porch: false, shutters: '#fff' }, 'summer'));
  });
});

describe('ghostPose', () => {
  it('stands on the box, turned the way three.js turns', () => {
    const s = createInitialState(1, 'Test');
    const p = ghostPose(s, 'storehouse', { x: 20, y: 22, rot: 0.5, w: 1, h: 1 });
    expect(p.x).toBe(20);
    expect(p.z).toBe(22);
    expect(p.rotY).toBeCloseTo(-0.5);
    expect(Number.isFinite(p.y)).toBe(true);
  });

  it('holds a decoration at the highest ground under it, as the built one stands', () => {
    const s = createInitialState(1, 'Test');
    const level = terrainHeight(s.map, 20, 22);
    s.map.pads.push({ x: 20.9, y: 22, rot: 0, w: 0.6, h: 1, level: level + 0.3, blend: 0.3, ownerId: -2 });
    const box = { x: 20, y: 22, rot: 0, w: 1.8, h: 0.2 };
    const high = Math.max(...obbCorners(box).map(([x, y]) => terrainHeight(s.map, x, y)));
    expect(ghostPose(s, 'fence', box).y).toBeCloseTo(high);
  });
});

describe('the ghost of a house in a Saxon village', () => {
  const surfaces = (saxon: boolean) => {
    const s = createInitialState(1, 'x');
    if (saxon) s.identity = 'saxon';
    return meshes(buildGhost(s, 'house')).map((m) => (m.material as THREE.Material).name);
  };

  it('has the tiles of the house that will stand there, not thatch', () => {
    expect(surfaces(true)).toContain('clay');
    expect(surfaces(true)).not.toContain('thatch');
    expect(surfaces(false)).toContain('thatch');
  });

  it('is laid out as the house will be on the plot it is held over', () => {
    const s = createInitialState(1, 'x');
    const shape = (g: THREE.Object3D) => new THREE.Box3().setFromObject(g).getSize(new THREE.Vector3()).toArray().map((v) => v.toFixed(3)).join();
    const shapes = new Set([20, 22, 24, 26].map((x) => shape(buildGhost(s, 'house', undefined, undefined, undefined, { x, y: 30 }))));
    expect(shapes.size).toBe(4);
  });

  it('is built anew once the village turns Saxon', () => {
    expect(ghostKey('house', undefined, 'summer', undefined, undefined, undefined, true)).not.toBe(ghostKey('house', undefined, 'summer'));
  });
});

describe('the ghost of a green from an older village', () => {
  it('is as small as the green', () => {
    const s = createInitialState(1, 'x');
    const stage = (size?: readonly [number, number]) => {
      const ghost = buildGhost(s, 'green', undefined, undefined, size);
      ghost.updateMatrixWorld(true);
      return new THREE.Box3().setFromObject(ghost.getObjectByName('stage')!).getSize(new THREE.Vector3()).x;
    };
    expect(stage([2, 2]) / stage()).toBeCloseTo(2 / 3);
  });
});

describe('the size of a ghost', () => {
  const box = { x: 0, y: 0, rot: 0, w: 7.13, h: 1.8 };

  it('is the size chosen for a bridge, stretched to the river it is held over', () => {
    const { size, stretch } = ghostSize('bridge', box);
    expect(size[1]).toBe(1.8);
    expect(size[0] * stretch).toBeCloseTo(7.13);
    // Nearly the same length is the same model, so moving the pointer along a river does not build one each time.
    expect(ghostSize('bridge', { ...box, w: 7.2 }).size).toEqual(size);
    expect(ghostSize('bridge', { ...box, w: 9 }).size).not.toEqual(size);
  });

  it('is the box of any other building, as it is', () => {
    expect(ghostSize('storehouse', box)).toEqual({ size: [7.13, 1.8], stretch: 1 });
  });
});
