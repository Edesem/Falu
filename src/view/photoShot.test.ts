import { photoShot, type ShotView } from './photoShot';

/** A view 1200 x 800 CSS pixels whose renderer draws `ratio` buffer pixels to each. */
function fakeView(pixelLook: boolean, ratio: number) {
  const canvas = { width: 0, height: 0 };
  const view: ShotView = {
    width: 1200,
    height: 800,
    pixelLook,
    renderer: {
      domElement: canvas as HTMLCanvasElement,
      capabilities: { maxTextureSize: 8192 },
      getPixelRatio: () => ratio,
      setPixelRatio: (r) => void (ratio = r),
    },
    resize: () => {
      canvas.width = Math.floor(1200 * ratio);
      canvas.height = Math.floor(800 * ratio);
    },
    render: vi.fn(),
  };
  view.resize();
  return { view, canvas, ratio: () => ratio };
}

function fakeCanvas() {
  const ctx = { imageSmoothingEnabled: true, drawImage: vi.fn() };
  const canvas = { width: 0, height: 0, getContext: () => ctx };
  return { ctx, canvas: canvas as unknown as HTMLCanvasElement };
}

describe('photoShot', () => {
  it('saves the pixel look as seen: the same small picture, blown up with hard edges', () => {
    const { view, canvas, ratio } = fakeView(true, 1 / 3);
    const big = fakeCanvas();
    let drawnAt = 0;
    view.render = () => void (drawnAt = canvas.width);
    const save = vi.fn();
    photoShot(view, save, () => big.canvas);
    expect(drawnAt).toBe(400);
    expect(big.ctx.imageSmoothingEnabled).toBe(false);
    expect(big.ctx.drawImage).toHaveBeenCalledWith(canvas, 0, 0, 2400, 1600);
    expect([big.canvas.width, big.canvas.height]).toEqual([2400, 1600]);
    expect(save).toHaveBeenCalledWith(big.canvas);
    expect(ratio()).toBe(1 / 3);
  });

  it('draws the smooth look at twice the size, then returns the view to its own resolution', () => {
    const { view, canvas, ratio } = fakeView(false, 1.5);
    const sizes: number[] = [];
    photoShot(view, (c) => sizes.push(c.width, c.height), () => fakeCanvas().canvas);
    expect(sizes).toEqual([2400, 1600]);
    expect(ratio()).toBe(1.5);
    expect(canvas.width).toBe(1800);
  });

  it('draws the smooth look twice at its new size, as the water mirrors the frame before', () => {
    const { view, canvas } = fakeView(false, 1.5);
    const drawnAt: number[] = [];
    view.render = () => void drawnAt.push(canvas.width);
    photoShot(view, () => expect(drawnAt).toEqual([2400, 2400]), () => fakeCanvas().canvas);
    expect(drawnAt).toHaveLength(2);
  });

  it('returns the view to its own resolution when saving fails', () => {
    const { view, ratio } = fakeView(false, 1.5);
    expect(() =>
      photoShot(view, () => {
        throw new Error('no');
      }),
    ).toThrow('no');
    expect(ratio()).toBe(1.5);
  });

  it('fails when the browser gives no 2D canvas to enlarge on', () => {
    const { view } = fakeView(true, 1 / 3);
    const save = vi.fn();
    expect(() => photoShot(view, save, () => ({ getContext: () => null }) as unknown as HTMLCanvasElement)).toThrow();
    expect(save).not.toHaveBeenCalled();
  });
});
