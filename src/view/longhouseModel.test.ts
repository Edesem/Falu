import { readFileSync } from 'node:fs';
import { Box3, Mesh, Object3D, Vector3 } from 'three';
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
    expect(size.z).toBeLessThanOrEqual(1);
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
