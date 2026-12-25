// @vitest-environment jsdom
import * as THREE from 'three';
import { BUILDABLE_KINDS } from '../sim/map';
import { createInitialState } from '../sim/state';
import { buildGhost, disposeGhost } from './buildingGhost';
import { buildTreeLibrary } from './ezTreeLibrary';
import { leafMaterialsMade, lindenTree, setPlantedTreeLibrary } from './plantedTrees';
import { compileInBackground, warmUpBuildings } from './warmUp';

const target = new THREE.WebGLRenderTarget(1, 1);

function fakeRenderer(compileAsync: () => Promise<unknown>) {
  let current: THREE.WebGLRenderTarget | null = null;
  const seen: (THREE.WebGLRenderTarget | null)[] = [];
  return {
    seen,
    getRenderTarget: () => current,
    setRenderTarget: (t: THREE.WebGLRenderTarget | null) => {
      current = t;
    },
    compileAsync: vi.fn(() => {
      seen.push(current);
      return compileAsync();
    }),
  };
}

describe('compileInBackground', () => {
  const [object, camera, scene] = [new THREE.Group(), new THREE.PerspectiveCamera(), new THREE.Scene()];

  it('builds the shaders for the target they will be drawn into, and puts the old target back at once', async () => {
    const r = fakeRenderer(async () => undefined);
    const done = compileInBackground(r as unknown as THREE.WebGLRenderer, object, camera, scene, target);
    expect(r.compileAsync).toHaveBeenCalledWith(object, camera, scene);
    expect(r.seen).toEqual([target]);
    expect(r.getRenderTarget()).toBeNull();
    await done;
  });

  it('never fails: a shader that cannot be built early is built when drawn', async () => {
    const rejects = fakeRenderer(() => Promise.reject(new Error('lost')));
    await expect(compileInBackground(rejects as unknown as THREE.WebGLRenderer, object, camera, scene, target)).resolves.toBeUndefined();
    const throws = fakeRenderer(() => {
      throw new Error('lost');
    });
    await expect(compileInBackground(throws as unknown as THREE.WebGLRenderer, object, camera, scene, target)).resolves.toBeUndefined();
    expect(throws.getRenderTarget()).toBeNull();
  });
});

describe('warmUpBuildings', () => {
  const s = createInitialState(1, 'Test');
  const now = async () => {};

  it('prepares the ghost, the building site and the finished building of every kind', async () => {
    const seen: THREE.Object3D[] = [];
    await warmUpBuildings(s, async (o) => void seen.push(o), () => false, now);
    expect(seen).toHaveLength(BUILDABLE_KINDS.length);
    for (const o of seen) {
      expect(o.children).toHaveLength(3);
      let ghostly = 0;
      let solid = 0;
      o.traverse((c) => {
        const m = (c as THREE.Mesh).material as THREE.Material | undefined;
        if (!m) return;
        if (m.forceSinglePass && m.transparent) ghostly++;
        else solid++;
      });
      expect(ghostly).toBeGreaterThan(0);
      expect(solid).toBeGreaterThan(0);
    }
  });

  it('takes one kind per idle moment, and waits for its shaders before the next', async () => {
    const log: string[] = [];
    await warmUpBuildings(s, async () => void log.push('compile'), () => false, async () => void log.push('idle'));
    expect(log.slice(0, 4)).toEqual(['idle', 'compile', 'idle', 'compile']);
  });

  it('stops when the view closes', async () => {
    let n = 0;
    await warmUpBuildings(s, async () => void n++, () => n >= 2, now);
    expect(n).toBe(2);
  });

  it('leaves the village as it was', async () => {
    const before = JSON.stringify(s);
    await warmUpBuildings(s, async () => {}, () => false, now);
    expect(JSON.stringify(s)).toBe(before);
  });
});

describe('warming up with a village green standing', () => {
  afterEach(() => setPlantedTreeLibrary(null));

  it('frees none of the linden’s leaves, which the green in the scene still wears', async () => {
    setPlantedTreeLibrary(buildTreeLibrary(await import('@dgreenheck/ez-tree'), 1));
    const s = createInitialState(1, 'x');
    lindenTree('spring');
    const freed = vi.fn();
    for (const m of leafMaterialsMade()) m.addEventListener('dispose', freed);
    await warmUpBuildings(s, async () => undefined, () => false);
    disposeGhost(buildGhost(s, 'green'));
    expect(leafMaterialsMade()).toHaveLength(1);
    expect(freed).not.toHaveBeenCalled();
  }, 60_000);
});
