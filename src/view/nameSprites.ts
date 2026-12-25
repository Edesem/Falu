import * as THREE from 'three';
import { markOverlay } from './aoLayer';

export interface NameSpot {
  id: number;
  text: string;
  /** The world point the label stands on. */
  x: number;
  y: number;
  z: number;
}

/** A label's look, in screen pixels. */
export interface NameStyle {
  font: number;
  padX: number;
  padY: number;
  ink: string;
  paper: string;
  /** Labels with a higher order are drawn over those with a lower one. */
  order: number;
}

export const VILLAGER_STYLE: NameStyle = { font: 13, padX: 6, padY: 2, ink: '#f0e3b8', paper: '#4a1210', order: 12 };
/** People of other villages: the villagers' label turned pale. */
export const STRANGER_STYLE: NameStyle = { ...VILLAGER_STYLE, ink: '#4a1210', paper: '#d8d2e0', order: 11 };
export const HOUSE_STYLE: NameStyle = { font: 16, padX: 8, padY: 3, ink: '#4a1210', paper: '#f0e3b8', order: 11 };

/** The stepped corner of the game's pixel frames. */
const NOTCH = 3;
const FAMILY = "'Falu Pixel Digits', 'Falu Pixel Accents', 'Pixelify Sans', system-ui, sans-serif";

/** A label's height on screen, in CSS pixels. */
export const labelHeight = (style: NameStyle) => style.font + 2 * (style.padY + NOTCH);

const screenRatio = () => Math.max(1, window.devicePixelRatio);

interface Entry {
  sprite: THREE.Sprite;
  text: string;
  /** The label's size in screen pixels. */
  w: number;
  h: number;
  /** The screen density it was painted for. */
  ratio: number;
}

/**
 * Name labels as sprites in the scene. They are drawn by the same camera in the same frame as what they name, so they
 * never trail behind it, and keep one size on screen at any zoom.
 */
export class NameSprites {
  private readonly labels = new Map<number, Entry>();

  constructor(
    private readonly scene: THREE.Scene,
    private readonly style: NameStyle = VILLAGER_STYLE,
  ) {}

  /**
   * Draws the labels flat onto `ctx`, a canvas of `width` x `height` CSS pixels at `ratio` device pixels each, over the
   * spots their sprites stand on, snapped to whole device pixels so the letters stay crisp.
   */
  drawFlat(ctx: CanvasRenderingContext2D, camera: THREE.Camera, width: number, height: number, ratio: number) {
    const at = new THREE.Vector3();
    for (const e of this.labels.values()) {
      at.copy(e.sprite.position).project(camera);
      const image = e.sprite.material.map?.image as HTMLCanvasElement | undefined;
      if (!image || at.z < -1 || at.z > 1) continue;
      const x = ((at.x + 1) / 2) * width - e.w / 2;
      const y = ((1 - at.y) / 2) * height - e.h;
      ctx.drawImage(image, Math.round(x * ratio), Math.round(y * ratio), image.width, image.height);
    }
  }

  /** Whether the sprites are drawn in the scene; off while a NameOverlay draws the labels instead. */
  show(visible: boolean) {
    for (const e of this.labels.values()) e.sprite.visible = visible;
  }

  private font() {
    return `${this.style.font}px ${FAMILY}`;
  }

  private paint(e: Entry, text: string, awaitFont = true) {
    e.text = text;
    e.ratio = screenRatio();
    // The pixel font comes in parts (ő and ș are in their own), fetched only when asked for: paint again when it is in.
    if (awaitFont && document.fonts && !document.fonts.check(this.font(), text))
      void document.fonts.load(this.font(), text).then(
        () => {
          if (e.text === text && [...this.labels.values()].includes(e)) this.paint(e, text, false);
        },
        () => undefined, // a font that cannot be fetched leaves the name in the fallback one
      );
    const { padX, ink, paper } = this.style;
    const canvas = document.createElement('canvas');
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    ctx.font = this.font();
    e.w = Math.ceil(ctx.measureText(text).width) + 2 * (padX + NOTCH);
    e.h = labelHeight(this.style);
    const { ratio } = e;
    canvas.width = Math.ceil(e.w * ratio);
    canvas.height = Math.ceil(e.h * ratio);
    // Sizing a canvas resets its context, so the font is set again.
    ctx.scale(ratio, ratio);
    ctx.font = this.font();
    const box = (color: string, inset: number) => {
      ctx.fillStyle = color;
      ctx.fillRect(inset + NOTCH, inset, e.w - 2 * (inset + NOTCH), e.h - 2 * inset);
      ctx.fillRect(inset, inset + NOTCH, e.w - 2 * inset, e.h - 2 * (inset + NOTCH));
    };
    box('#4a1210', 0);
    box(paper, 2);
    ctx.fillStyle = ink;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(text, e.w / 2, e.h / 2 + 1);
    const texture = new THREE.CanvasTexture(canvas);
    texture.colorSpace = THREE.SRGBColorSpace;
    texture.generateMipmaps = false;
    texture.minFilter = THREE.LinearFilter;
    e.sprite.material.map?.dispose();
    e.sprite.material.map = texture;
    e.sprite.material.needsUpdate = true;
  }

  /** Shows a label for each of `list` and removes the rest. `viewHeight` is the view's height in CSS pixels. */
  update(list: readonly NameSpot[], camera: THREE.PerspectiveCamera, viewHeight: number) {
    const live = new Set(list.map((l) => l.id));
    for (const [id, e] of this.labels)
      if (!live.has(id)) {
        this.drop(e);
        this.labels.delete(id);
      }
    // With size attenuation off, one unit of scale covers this many pixels.
    const perUnit = (camera.projectionMatrix.elements[5] * Math.max(1, viewHeight)) / 2;
    for (const l of list) {
      let e = this.labels.get(l.id);
      if (!e) {
        const sprite = markOverlay(new THREE.Sprite(new THREE.SpriteMaterial({ depthTest: false, depthWrite: false, sizeAttenuation: false, toneMapped: false, fog: false })));
        sprite.center.set(0.5, 0); // the label stands on its point
        sprite.renderOrder = this.style.order;
        this.scene.add(sprite);
        e = { sprite, text: '', w: 0, h: 0, ratio: 0 };
        this.labels.set(l.id, e);
      }
      if (e.text !== l.text || e.ratio !== screenRatio()) this.paint(e, l.text);
      e.sprite.position.set(l.x, l.y, l.z);
      e.sprite.scale.set(e.w / perUnit, e.h / perUnit, 1);
    }
  }

  private drop(e: Entry) {
    this.scene.remove(e.sprite);
    e.sprite.material.map?.dispose();
    e.sprite.material.dispose();
  }

  dispose() {
    for (const e of this.labels.values()) this.drop(e);
    this.labels.clear();
  }
}

/**
 * A canvas over the view for the names in the pixel look. There the scene is drawn small and blown up into blocks, which
 * makes names unreadable, so they are drawn here at the screen's resolution instead. Drawn in the same frame and by the
 * same camera as the scene, so they stay on what they name.
 */
export class NameOverlay {
  readonly canvas = document.createElement('canvas');

  constructor() {
    Object.assign(this.canvas.style, { position: 'absolute', left: '0', top: '0', width: '100%', height: '100%', pointerEvents: 'none', display: 'none' });
  }

  /**
   * Call every frame before the scene is rendered. With `sharp` the labels of `layers` (bottom first) are drawn here and
   * left out of the scene; without it they are left to the scene. `width` and `height` are the view's CSS size.
   */
  draw(layers: readonly NameSprites[], camera: THREE.Camera, width: number, height: number, sharp: boolean) {
    for (const layer of layers) layer.show(!sharp);
    // Not the hidden attribute: the view's own canvas styles would override it and leave the last names showing.
    this.canvas.style.display = sharp ? 'block' : 'none';
    if (!sharp) return;
    const ratio = screenRatio();
    const w = Math.round(width * ratio);
    const h = Math.round(height * ratio);
    if (this.canvas.width !== w) this.canvas.width = w;
    if (this.canvas.height !== h) this.canvas.height = h;
    const ctx = this.canvas.getContext('2d');
    if (!ctx) return;
    ctx.clearRect(0, 0, w, h);
    camera.updateMatrixWorld();
    for (const layer of layers) layer.drawFlat(ctx, camera, width, height, ratio);
  }
}
