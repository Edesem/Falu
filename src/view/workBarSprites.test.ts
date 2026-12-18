// @vitest-environment jsdom
import * as THREE from 'three';
import { WorkBarSprites } from './workBarSprites';

const ground = () => 0;
const bar = (nodeId: number, left = 0.5) => ({ nodeId, x: nodeId, y: 2, left });

beforeEach(() => {
  // jsdom has no canvas: a stub 2D context is enough to paint into.
  const ctx = { clearRect: vi.fn(), fillRect: vi.fn(), fillStyle: '' };
  vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(ctx as unknown as CanvasRenderingContext2D);
});

afterEach(() => vi.restoreAllMocks());

describe('WorkBarSprites (#211)', () => {
  it('adds a sprite per bar, floating above the node', () => {
    const scene = new THREE.Scene();
    const bars = new WorkBarSprites(scene);
    bars.update([bar(1), bar(2)], () => 3);
    const sprites = scene.children.filter((c) => c instanceof THREE.Sprite);
    expect(sprites).toHaveLength(2);
    expect(sprites[0].position.x).toBe(1);
    expect(sprites[0].position.y).toBeGreaterThan(3);
    expect(sprites[0].position.z).toBe(2);
  });

  it('keeps the same sprite for a node from frame to frame', () => {
    const scene = new THREE.Scene();
    const bars = new WorkBarSprites(scene);
    bars.update([bar(1)], ground);
    const first = scene.children[0];
    bars.update([bar(1, 0.4)], ground);
    expect(scene.children).toEqual([first]);
  });

  it('repaints only when the fill moves by a pixel', () => {
    const scene = new THREE.Scene();
    const bars = new WorkBarSprites(scene);
    bars.update([bar(1, 0.5)], ground);
    const texture = (scene.children[0] as THREE.Sprite).material.map!;
    const version = texture.version;
    bars.update([bar(1, 0.5001)], ground);
    expect(texture.version).toBe(version);
    bars.update([bar(1, 0.2)], ground);
    expect(texture.version).toBeGreaterThan(version);
  });

  it('removes and frees the bar of a node nobody works any more', () => {
    const scene = new THREE.Scene();
    const bars = new WorkBarSprites(scene);
    bars.update([bar(1), bar(2)], ground);
    const gone = scene.children.find((c) => c.position.x === 2) as THREE.Sprite;
    const freed = vi.spyOn(gone.material.map!, 'dispose');
    const matFreed = vi.spyOn(gone.material, 'dispose');
    bars.update([bar(1)], ground);
    expect(scene.children).toHaveLength(1);
    expect(scene.children[0].position.x).toBe(1);
    expect(freed).toHaveBeenCalled();
    expect(matFreed).toHaveBeenCalled();
  });

  it('frees everything on dispose', () => {
    const scene = new THREE.Scene();
    const bars = new WorkBarSprites(scene);
    bars.update([bar(1), bar(2)], ground);
    const textures = scene.children.map((c) => vi.spyOn((c as THREE.Sprite).material.map!, 'dispose'));
    bars.dispose();
    expect(scene.children).toHaveLength(0);
    for (const t of textures) expect(t).toHaveBeenCalled();
  });

  it('paints a construction site bar green however little is built, and an empty one still shows', () => {
    const fills: string[] = [];
    const ctx = {
      clearRect: vi.fn(),
      fillRect: vi.fn(),
      set fillStyle(v: string) {
        fills.push(v);
      },
    };
    vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(ctx as unknown as CanvasRenderingContext2D);
    const scene = new THREE.Scene();
    const bars = new WorkBarSprites(scene);
    bars.update([{ nodeId: 7, x: 1, y: 2, left: 0.05, site: true }], ground);
    expect(fills).toContain('#79b34a');
    expect(fills).not.toContain('#d2562f'); // the red a nearly-empty node bar gets
    expect(scene.children.filter((c) => c instanceof THREE.Sprite)).toHaveLength(1);
  });
});
