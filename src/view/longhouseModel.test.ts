import { readFileSync } from 'node:fs';
import { Box3, BufferAttribute, DoubleSide, Mesh, MeshBasicMaterial, Object3D, Raycaster, Vector3 } from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';

/**
 * The Blender-made traditional long house (public/models/longhouse.glb, built by
 * tools/blender/longhouse.py). These checks keep the model usable in the game:
 * it must sit on the ground, fit a house plot, stay cheap to draw and carry the
 * named parts the view code looks for.
 */
const file = new URL('../../public/models/longhouse.glb', import.meta.url);

async function load(): Promise<Object3D> {
  const bytes = readFileSync(file);
  const buffer = bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength);
  const gltf = await new GLTFLoader().parseAsync(buffer, '');
  return gltf.scene;
}

function meshes(root: Object3D): Mesh[] {
  const out: Mesh[] = [];
  root.traverse((o) => {
    if ((o as Mesh).isMesh) out.push(o as Mesh);
  });
  return out;
}

describe('long house model', () => {
  it('stands on the ground, is longer than it is wide and stays inside a house plot', async () => {
    const root = await load();
    const box = new Box3().setFromObject(root);
    const size = box.getSize(new Vector3());
    expect(box.min.y).toBeGreaterThan(-0.01);
    expect(box.min.y).toBeLessThan(0.01);
    expect(size.x).toBeLessThanOrEqual(0.9);
    // The hipped ends overhang as far as the sides do.
    expect(size.z).toBeLessThanOrEqual(1.08);
    expect(size.z).toBeGreaterThan(size.x * 1.2); // a long house, not a cube
    expect(size.y).toBeGreaterThan(0.5);
    expect(size.y).toBeLessThan(0.95);
  });

  it('is cheap enough to draw many of', async () => {
    const root = await load();
    let triangles = 0;
    for (const m of meshes(root)) {
      const index = m.geometry.index;
      triangles += (index ? index.count : m.geometry.getAttribute('position').count) / 3;
    }
    expect(triangles).toBeGreaterThan(500);
    expect(triangles).toBeLessThan(12000);
  });

  it('names its materials so the game can restyle them', async () => {
    const root = await load();
    const names = new Set(meshes(root).flatMap((m) => [m.material].flat().map((mat) => mat.name)));
    for (const n of ['plaster', 'plinth', 'thatch', 'darkwood', 'glass']) expect(names).toContain(n);
  });

  it('carries the thatch colours in its vertices, so the roof is not plain white', async () => {
    const root = await load();
    const thatch = meshes(root).find((m) => [m.material].flat().some((mat) => mat.name === 'thatch'));
    expect(thatch).toBeDefined();
    expect(thatch!.geometry.getAttribute('color')).toBeDefined();
  });

  it('marks every window on the front and the two long sides, so the game can hang flower boxes there', async () => {
    const root = await load();
    const marks = (face: string) => {
      const found: Object3D[] = [];
      root.traverse((o) => {
        if (o.name.startsWith(`window_${face}_`)) found.push(o);
      });
      return found;
    };
    expect(marks('front')).toHaveLength(2);
    expect(marks('right')).toHaveLength(2);
    expect(marks('left')).toHaveLength(3);
    // A mark stands just outside its wall: the right wall is at x = +0.23, the left at x = -0.23, the front at z = -0.4.
    for (const o of marks('right')) expect(o.getWorldPosition(new Vector3()).x).toBeGreaterThan(0.23);
    for (const o of marks('left')) expect(o.getWorldPosition(new Vector3()).x).toBeLessThan(-0.23);
    for (const o of marks('front')) expect(o.getWorldPosition(new Vector3()).z).toBeLessThan(-0.4);
  });

  it('marks where the chimney smoke rises', async () => {
    const root = await load();
    const smoke = root.getObjectByName('smoke');
    expect(smoke).toBeDefined();
    const p = smoke!.getWorldPosition(new Vector3());
    expect(p.y).toBeGreaterThan(0.4);
  });
});

/** The corners of every mesh of a material, in the model's own coordinates. */
function points(root: Object3D, material: string): Vector3[] {
  root.updateMatrixWorld(true);
  return meshes(root)
    .filter((m) => [m.material].flat().some((mat) => mat.name === material))
    .flatMap((m) => {
      const at = m.geometry.getAttribute('position') as BufferAttribute;
      return Array.from({ length: at.count }, (_, i) => new Vector3().fromBufferAttribute(at, i).applyMatrix4(m.matrixWorld));
    });
}

describe('the long house’s hipped roof', () => {
  /** Where the ridge begins and ends, along the house. */
  const [RIDGE_FRONT, RIDGE_BACK] = [-0.18, 0.17];

  it('has its ridge in the middle and comes down to the eaves at both ends', async () => {
    const thatch = points(await load(), 'thatch');
    const top = Math.max(...thatch.map((p) => p.y));
    for (const p of thatch.filter((p) => p.y > top - 0.02)) {
      expect(p.z).toBeGreaterThan(RIDGE_FRONT - 0.04);
      expect(p.z).toBeLessThan(RIDGE_BACK + 0.04);
    }
    for (const p of thatch.filter((p) => Math.abs(p.z) > 0.48)) expect(p.y).toBeLessThan(0.37);
  });

  it('covers every wall, on all four sides', async () => {
    const root = await load();
    const thatch = meshes(root).filter((m) => [m.material].flat().some((mat) => mat.name === 'thatch'));
    for (const m of thatch) (m.material as MeshBasicMaterial) = new MeshBasicMaterial({ side: DoubleSide });
    // The wall's own corners, and not the chimney's, which goes through.
    const walls = points(root, 'plaster').filter((p) => Math.abs(p.x) > 0.1 && p.y > 0.2);
    expect(walls.length).toBeGreaterThan(8);
    for (const p of walls) {
      const hits = new Raycaster(new Vector3(p.x, 2, p.z), new Vector3(0, -1, 0)).intersectObjects(thatch);
      expect(Math.max(...hits.map((h) => h.point.y)), `${p.x.toFixed(2)} ${p.z.toFixed(2)}`).toBeGreaterThan(p.y);
    }
  });

  it('has no gable boards left', async () => {
    const boards = points(await load(), 'darkwood').filter((p) => p.y > 0.42 && Math.abs(p.x) > 0.1 && Math.abs(p.z) > 0.38);
    // What is that high at the ends is under the thatch’s own hips.
    expect(boards).toHaveLength(0);
  });

  it('has the chimney through the ridge, with the smoke above it', async () => {
    const root = await load();
    const smoke = root.getObjectByName('smoke')!.getWorldPosition(new Vector3());
    const top = Math.max(...points(root, 'thatch').map((p) => p.y));
    expect(smoke.z).toBeGreaterThan(RIDGE_FRONT + 0.04);
    expect(smoke.z).toBeLessThan(RIDGE_BACK - 0.04);
    expect(smoke.y).toBeGreaterThan(top + 0.1);
  });
});
