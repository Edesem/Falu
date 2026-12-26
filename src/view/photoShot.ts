import { photoRatio } from '../ui/photoSettings';

/** What taking a picture needs of the view: its size in CSS pixels, how it is drawn, and the way to draw it again. */
export interface ShotView {
  width: number;
  height: number;
  pixelLook: boolean;
  renderer: {
    domElement: HTMLCanvasElement;
    capabilities: { maxTextureSize: number };
    getPixelRatio(): number;
    setPixelRatio(ratio: number): void;
  };
  /** Fits the render targets to the renderer's pixel ratio. */
  resize(): void;
  render(): void;
}

/**
 * Draws one frame at PHOTO_SCALE times the view's size and hands it to `save`, which must read it before returning. In
 * the pixel look the frame is drawn as on screen and then enlarged with hard edges, as the browser does: drawn sharper,
 * it would lose its big pixels. The view is left at its own resolution.
 */
export function photoShot(view: ShotView, save: (picture: HTMLCanvasElement) => void, createCanvas = () => document.createElement('canvas')): void {
  const { renderer, width, height } = view;
  const scale = photoRatio(width, height, renderer.capabilities.maxTextureSize);
  if (view.pixelLook) {
    view.render();
    const big = createCanvas();
    big.width = Math.floor(width * scale);
    big.height = Math.floor(height * scale);
    const ctx = big.getContext('2d');
    if (!ctx) throw new Error('No 2D canvas to enlarge the picture on');
    ctx.imageSmoothingEnabled = false;
    ctx.drawImage(renderer.domElement, 0, 0, big.width, big.height);
    save(big);
    return;
  }
  const before = renderer.getPixelRatio();
  try {
    renderer.setPixelRatio(scale);
    view.resize();
    // The water mirrors the frame before, and the resize emptied it: the first drawing is only for the second to mirror.
    view.render();
    view.render();
    save(renderer.domElement);
  } finally {
    renderer.setPixelRatio(before);
    view.resize();
  }
}
