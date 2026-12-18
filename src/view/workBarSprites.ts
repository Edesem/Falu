import * as THREE from 'three';
import { markOverlay } from './aoLayer';
import type { WorkBar } from './workBars';

const W = 64;
const H = 10;
/** The bar's size in world units, and how far above the ground it floats. */
const SIZE: [number, number] = [0.7, 0.7 * (H / W)];
const HEIGHT = 1.5;
/** The fill is redrawn only when it moves by at least a pixel. */
const steps = W - 4;

interface Entry {
  sprite: THREE.Sprite;
  canvas: HTMLCanvasElement;
  texture: THREE.CanvasTexture;
  px: number;
}

function paint(e: Entry, left: number, site = false) {
  const px = Math.round(left * steps);
  if (px === e.px) return;
  e.px = px;
  const ctx = e.canvas.getContext('2d');
  if (!ctx) return;
  ctx.clearRect(0, 0, W, H);
  ctx.fillStyle = '#2b2118';
  ctx.fillRect(0, 0, W, H);
  // A node's bar shows what is left (green, then amber, then red as it runs out); a site's shows what is built, always green.
  ctx.fillStyle = site || left > 0.5 ? '#79b34a' : left > 0.2 ? '#e0b43a' : '#d2562f';
  ctx.fillRect(2, 2, px, H - 4);
  e.texture.needsUpdate = true;
}

/** Floating bars above the nodes villagers are working (how much is left) and above construction sites (how much is built). */
export class WorkBarSprites {
  private readonly bars = new Map<number, Entry>();
  constructor(private readonly scene: THREE.Scene) {}

  /** Shows a bar for each of `list`, floating `heightAt(x, y)` plus a little above the ground; removes the rest. */
  update(list: readonly WorkBar[], heightAt: (x: number, y: number) => number) {
    const live = new Set(list.map((b) => b.nodeId));
    for (const [id, e] of this.bars)
      if (!live.has(id)) {
        this.drop(e);
        this.bars.delete(id);
      }
    for (const b of list) {
      let e = this.bars.get(b.nodeId);
      if (!e) {
        const canvas = document.createElement('canvas');
        canvas.width = W;
        canvas.height = H;
        const texture = new THREE.CanvasTexture(canvas);
        texture.colorSpace = THREE.SRGBColorSpace;
        const sprite = markOverlay(new THREE.Sprite(new THREE.SpriteMaterial({ map: texture, depthTest: false })));
        sprite.scale.set(SIZE[0], SIZE[1], 1);
        sprite.renderOrder = 10;
        this.scene.add(sprite);
        e = { sprite, canvas, texture, px: -1 };
        this.bars.set(b.nodeId, e);
      }
      e.sprite.position.set(b.x, heightAt(b.x, b.y) + HEIGHT, b.y);
      paint(e, b.left, b.site);
    }
  }

  private drop(e: Entry) {
    this.scene.remove(e.sprite);
    e.texture.dispose();
    e.sprite.material.dispose();
  }

  dispose() {
    for (const e of this.bars.values()) this.drop(e);
    this.bars.clear();
  }
}
