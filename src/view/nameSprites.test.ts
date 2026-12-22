// @vitest-environment jsdom
import * as THREE from 'three';
import { OVERLAY_LAYER } from './aoLayer';
import { NameSprites } from './nameSprites';

const fillText = vi.fn();

beforeEach(() => {
  // jsdom has no canvas: a stub 2D context is enough to paint into.
  const ctx = { fillRect: vi.fn(), fillText, scale: vi.fn(), measureText: (t: string) => ({ width: t.length * 7 }) };
  vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(ctx as unknown as CanvasRenderingContext2D);
});

afterEach(() => {
  vi.restoreAllMocks();
  fillText.mockClear();
});

const label = (id: number, text = 'Santo family') => ({ id, text, x: id, y: 2, z: 3 });
const camera = () => new THREE.PerspectiveCamera(50, 1.5, 0.1, 100);
const sprites = (scene: THREE.Scene) => scene.children.filter((c): c is THREE.Sprite => c instanceof THREE.Sprite);
/** How tall a sprite comes out on a screen `height` pixels high. */
const screenHeight = (s: THREE.Sprite, cam: THREE.PerspectiveCamera, height: number) => (s.scale.y * cam.projectionMatrix.elements[5] * height) / 2;

describe('NameSprites', () => {
  it('puts a written label in the scene at its spot, over the other things', () => {
    const scene = new THREE.Scene();
    new NameSprites(scene).update([label(1)], camera(), 800);
    const [s] = sprites(scene);
    expect(s.position.toArray()).toEqual([1, 2, 3]);
    expect(s.center.y).toBe(0);
    expect(s.material.depthTest).toBe(false);
    expect(s.layers.isEnabled(OVERLAY_LAYER)).toBe(true);
    expect(fillText).toHaveBeenCalledWith('Santo family', expect.any(Number), expect.any(Number));
  });

  it('keeps the same size in pixels at any window height and zoom', () => {
    const scene = new THREE.Scene();
    const names = new NameSprites(scene);
    const cam = camera();
    names.update([label(1)], cam, 800);
    const [s] = sprites(scene);
    const px = screenHeight(s, cam, 800);
    expect(s.material.sizeAttenuation).toBe(false);
    cam.fov = 30;
    cam.updateProjectionMatrix();
    names.update([label(1)], cam, 400);
    expect(screenHeight(s, cam, 400)).toBeCloseTo(px);
  });

  it('reuses a sprite and repaints only when its text changes', () => {
    const scene = new THREE.Scene();
    const names = new NameSprites(scene);
    names.update([label(1)], camera(), 800);
    const first = sprites(scene)[0];
    names.update([{ ...label(1), x: 9 }], camera(), 800);
    expect(sprites(scene)).toEqual([first]);
    expect(first.position.x).toBe(9);
    expect(fillText).toHaveBeenCalledTimes(1);
    names.update([label(1, 'Pop family')], camera(), 800);
    expect(fillText).toHaveBeenLastCalledWith('Pop family', expect.any(Number), expect.any(Number));
  });

  it('removes labels that are no longer listed, and all of them on dispose', () => {
    const scene = new THREE.Scene();
    const names = new NameSprites(scene);
    names.update([label(1), label(2)], camera(), 800);
    names.update([label(2)], camera(), 800);
    expect(sprites(scene)).toHaveLength(1);
    names.dispose();
    expect(sprites(scene)).toHaveLength(0);
  });
});

describe('NameSprites sharpness', () => {
  afterEach(() => {
    Reflect.deleteProperty(document, 'fonts');
    vi.unstubAllGlobals();
  });

  it('paints a name again once the letters it needs have loaded', async () => {
    let loaded = false;
    const load = vi.fn(async () => {
      loaded = true;
      return [];
    });
    Object.defineProperty(document, 'fonts', { configurable: true, value: { check: () => loaded, load } });
    new NameSprites(new THREE.Scene()).update([label(1, 'Erdős family')], camera(), 800);
    expect(load).toHaveBeenCalledWith(expect.any(String), 'Erdős family');
    await vi.waitFor(() => expect(fillText).toHaveBeenCalledTimes(2));
  });

  it('uses the corrected Hungarian letters ahead of the pixel font, like the rest of the game (#669)', () => {
    const check = vi.fn(() => true);
    Object.defineProperty(document, 'fonts', { configurable: true, value: { check, load: vi.fn() } });
    new NameSprites(new THREE.Scene()).update([label(1, 'Sütő family')], camera(), 800);
    expect(check).toHaveBeenCalledWith(expect.stringMatching(/'Falu Pixel Accents', 'Pixelify Sans'/), 'Sütő family');
  });

  it('paints again when the screen density changes', () => {
    const names = new NameSprites(new THREE.Scene());
    vi.stubGlobal('devicePixelRatio', 1);
    names.update([label(1)], camera(), 800);
    vi.stubGlobal('devicePixelRatio', 2);
    names.update([label(1)], camera(), 800);
    expect(fillText).toHaveBeenCalledTimes(2);
  });
});
