// @vitest-environment jsdom
import * as THREE from 'three';
import { OVERLAY_LAYER } from './aoLayer';
import { villageBadges } from './nameBadge';
import { NameOverlay, NameSprites } from './nameSprites';
import { createInitialState } from '../sim/state';

const fillText = vi.fn();
const drawImage = vi.fn();
const clearRect = vi.fn();

beforeEach(() => {
  // jsdom has no canvas: a stub 2D context is enough to paint into.
  const ctx = { fillRect: vi.fn(), fillText, drawImage, clearRect, scale: vi.fn(), setTransform: vi.fn(), measureText: (t: string) => ({ width: t.length * 7 }) };
  vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(ctx as unknown as CanvasRenderingContext2D);
});

afterEach(() => {
  vi.restoreAllMocks();
  fillText.mockClear();
  drawImage.mockClear();
  clearRect.mockClear();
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

  it('leaves a name in the fallback font when its letters fail to load, without an unhandled rejection (#672)', async () => {
    const failed = Promise.reject(new Error('blocked'));
    failed.catch(() => undefined); // the test's own copy is handled; what `then` returns from it is not
    const then = vi.spyOn(failed, 'then');
    Object.defineProperty(document, 'fonts', { configurable: true, value: { check: () => false, load: () => failed } });
    new NameSprites(new THREE.Scene()).update([label(1)], camera(), 800);
    const chained = then.mock.results[0].value as Promise<unknown>;
    await expect(chained).resolves.toBeUndefined();
    expect(fillText).toHaveBeenCalledTimes(1);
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

describe('NameOverlay (names in the pixel look)', () => {
  afterEach(() => vi.unstubAllGlobals());

  /** A camera at the origin looking down -z, so a label at (0, 0, -5) is in the middle of the view. */
  const ahead = () => {
    const cam = camera();
    cam.updateMatrixWorld();
    return cam;
  };
  const at = (z: number, id = 1) => ({ id, text: 'Pop', x: 0, y: 0, z });

  function setup(spots = [at(-5)]) {
    vi.stubGlobal('devicePixelRatio', 2);
    const scene = new THREE.Scene();
    const names = new NameSprites(scene);
    const overlay = new NameOverlay();
    const cam = ahead();
    names.update(spots, cam, 600);
    return { scene, names, overlay, cam };
  }

  it('draws each name itself, at the screen resolution, standing on its spot', () => {
    const { scene, names, overlay, cam } = setup();
    overlay.draw([names], cam, 900, 600, true);
    expect([overlay.canvas.width, overlay.canvas.height]).toEqual([1800, 1200]);
    // "Pop" is 21 wide in the stub, plus padding and corners: 39 x 23 CSS pixels, its bottom centre mid-view.
    expect(drawImage).toHaveBeenCalledWith(expect.any(HTMLCanvasElement), 861, 554, 78, 46);
    // The scene's own copy, which the pixel look would blur into blocks, is not drawn.
    expect(sprites(scene)[0].visible).toBe(false);
    expect(overlay.canvas.style.display).toBe('block');
  });

  it('copies a name pixel for pixel on a scaled screen, so the letters are not resampled', () => {
    vi.stubGlobal('devicePixelRatio', 1.75);
    const names = new NameSprites(new THREE.Scene());
    const cam = ahead();
    names.update([at(-5)], cam, 600);
    new NameOverlay().draw([names], cam, 900, 600, true);
    const [image, , , w, h] = drawImage.mock.calls[0] as [HTMLCanvasElement, number, number, number, number];
    expect([w, h]).toEqual([image.width, image.height]);
  });

  it('hands the names back to the scene when the pixel look is off', () => {
    const { scene, names, overlay, cam } = setup();
    overlay.draw([names], cam, 900, 600, true);
    drawImage.mockClear();
    overlay.draw([names], cam, 900, 600, false);
    expect(drawImage).not.toHaveBeenCalled();
    expect(sprites(scene)[0].visible).toBe(true);
    expect(overlay.canvas.style.display).toBe('none');
  });

  it('leaves out names behind the camera', () => {
    const { names, overlay, cam } = setup([at(5)]);
    overlay.draw([names], cam, 900, 600, true);
    expect(drawImage).not.toHaveBeenCalled();
  });

  it('wipes the last frame before drawing the next', () => {
    const { names, overlay, cam } = setup();
    overlay.draw([names], cam, 900, 600, true);
    overlay.draw([names], cam, 900, 600, true);
    expect(clearRect).toHaveBeenCalledTimes(2);
  });

  it('never takes the pointer from the view under it', () => {
    expect(new NameOverlay().canvas.style.pointerEvents).toBe('none');
  });
});

describe('neighbouring villages', () => {
  it('are named where they stand once found, and not before', () => {
    const state = createInitialState(1);
    expect(villageBadges(state)).toEqual([]);
    const n = state.neighbours[1];
    n.foundOn = 0;
    expect(villageBadges(state)).toEqual([{ id: 1, text: n.name, x: n.x, z: n.y }]);
  });
});
