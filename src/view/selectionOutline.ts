import * as THREE from 'three';
import { selectedVillagerIds, type Selection } from '../ui/uiState';

/** How wide the yellow rim is, in screen (CSS) pixels. */
const OUTLINE_WIDTH = 2.5;
const OUTLINE_COLOR = 0xffd35a;
/** Gaps in a shape up to about twice this (screen pixels) are filled, so the rim runs round a crown, not every leaf. */
const GAP_RADIUS = 8;

const VERTEX = 'varying vec2 vUv; void main() { vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }';

/** Looks up what the scene draws for each kind of thing that can be selected. */
export interface Drawn {
  villager: (id: number) => THREE.Object3D | null | undefined;
  building: (id: number) => THREE.Object3D | null | undefined;
  place: (id: number) => THREE.Object3D | null | undefined;
  node: (id: number) => THREE.Object3D | null | undefined;
}

/** The objects to outline for a selection: whoever and whatever is selected and on show. */
export function outlineTargets(sel: Selection, drawn: Drawn): THREE.Object3D[] {
  const found =
    sel?.type === 'villager' || sel?.type === 'villagers'
      ? selectedVillagerIds(sel).map(drawn.villager)
      : sel
        ? [drawn[sel.type](sel.id)]
        : [];
  return found.filter((o): o is THREE.Object3D => !!o?.visible);
}

/** The parts of three's renderer the outline needs, so tests can stand in for WebGL. */
export interface OutlineRenderer {
  autoClear: boolean;
  getDrawingBufferSize: (target: THREE.Vector2) => THREE.Vector2;
  getPixelRatio: () => number;
  getRenderTarget: () => THREE.WebGLRenderTarget | null;
  setRenderTarget: (target: THREE.WebGLRenderTarget | null) => void;
  getClearColor: (target: THREE.Color) => THREE.Color;
  getClearAlpha: () => number;
  setClearColor: (color: THREE.ColorRepresentation, alpha?: number) => void;
  clear: () => void;
  render: (scene: THREE.Object3D, camera: THREE.Camera) => void;
}

/** Skips a draw without hiding what hangs under the object, as `visible = false` would. */
const unseen = new THREE.MeshBasicMaterial({ visible: false });

type Drawable = THREE.Object3D & { material: THREE.Material | THREE.Material[] };

/**
 * A yellow rim around whatever is selected. The targets are drawn flat into a mask of their own, and the rim is painted
 * over the finished frame just outside that shape. So a walking person, a house of many parts and a tree all get one
 * even line of the same width, with or without the screen effects, and it shows even where something stands in front.
 */
export class SelectionOutline {
  private readonly mask = new THREE.WebGLRenderTarget(1, 1, { samples: 4 });
  private readonly closing = [new THREE.WebGLRenderTarget(1, 1), new THREE.WebGLRenderTarget(1, 1)] as const;
  private readonly flat = new Map<string, THREE.MeshBasicMaterial>();
  private readonly size = new THREE.Vector2();
  private readonly clearColor = new THREE.Color();
  private readonly camera = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
  private readonly rim = new THREE.ShaderMaterial({
    uniforms: {
      mask: { value: this.closing[1].texture },
      step: { value: new THREE.Vector2() },
      // The numbers go to the screen as they are, so they must not be turned into linear light first.
      color: { value: new THREE.Color().setHex(OUTLINE_COLOR, THREE.LinearSRGBColorSpace) },
    },
    vertexShader: VERTEX,
    fragmentShader: `
      uniform sampler2D mask;
      uniform vec2 step;
      uniform vec3 color;
      varying vec2 vUv;
      void main() {
        float near = 0.0;
        for (int i = 0; i < 16; i++) {
          float a = float(i) * 0.3926991;
          vec2 d = vec2(cos(a), sin(a)) * step;
          near = max(near, max(texture2D(mask, vUv + d).a, texture2D(mask, vUv + d * 0.5).a));
        }
        // Thin leaves only part-fill a pixel: count any real cover as solid, or their rim fades away.
        float alpha = smoothstep(0.05, 0.35, near) * (1.0 - smoothstep(0.05, 0.35, texture2D(mask, vUv).a));
        if (alpha < 0.01) discard;
        gl_FragColor = vec4(color, alpha);
      }`,
    transparent: true,
    depthTest: false,
    depthWrite: false,
  });
  /** One line of the gap filling: each pixel takes the most (grow) or the least (shrink) along `step`. */
  private readonly spread = new THREE.ShaderMaterial({
    uniforms: { source: { value: null as THREE.Texture | null }, step: { value: new THREE.Vector2() }, shrink: { value: 0 } },
    vertexShader: VERTEX,
    fragmentShader: `
      uniform sampler2D source;
      uniform vec2 step;
      uniform float shrink;
      varying vec2 vUv;
      void main() {
        float most = 0.0;
        float least = 1.0;
        for (int i = -4; i <= 4; i++) {
          float a = texture2D(source, vUv + step * float(i)).a;
          most = max(most, a);
          least = min(least, a);
        }
        gl_FragColor = vec4(mix(most, least, shrink));
      }`,
    blending: THREE.NoBlending,
    depthTest: false,
    depthWrite: false,
  });
  private readonly quad = new THREE.Mesh<THREE.PlaneGeometry, THREE.ShaderMaterial>(new THREE.PlaneGeometry(2, 2), this.rim);

  /** Paints the rim around `targets` over what is already on screen; costs nothing when there are none. */
  render(renderer: OutlineRenderer, targets: readonly THREE.Object3D[], camera: THREE.Camera): void {
    if (!targets.length) return;
    renderer.getDrawingBufferSize(this.size);
    if (this.mask.width !== this.size.x || this.mask.height !== this.size.y)
    {
      this.mask.setSize(this.size.x, this.size.y);
      // Filling gaps needs no fine detail, and at half size it is an eighth of the work.
      for (const t of this.closing) t.setSize(Math.ceil(this.size.x / 2), Math.ceil(this.size.y / 2));
    }
    const width = OUTLINE_WIDTH * renderer.getPixelRatio();
    (this.rim.uniforms.step.value as THREE.Vector2).set(width / this.size.x, width / this.size.y);

    const before = { target: renderer.getRenderTarget(), alpha: renderer.getClearAlpha(), autoClear: renderer.autoClear };
    renderer.getClearColor(this.clearColor);
    renderer.autoClear = false;
    renderer.setRenderTarget(this.mask);
    renderer.setClearColor(0x000000, 0);
    renderer.clear();
    for (const target of targets) this.drawFlat(renderer, target, camera);
    this.fillGaps(renderer);
    renderer.setRenderTarget(before.target);
    renderer.setClearColor(this.clearColor, before.alpha);
    this.quad.material = this.rim;
    renderer.render(this.quad, this.camera);
    renderer.autoClear = before.autoClear;
  }

  /** Grows the mask and shrinks it back, a row then a column each time; the result ends up in `closing[1]`. */
  private fillGaps(renderer: OutlineRenderer): void {
    const reach = (GAP_RADIUS * renderer.getPixelRatio()) / 4;
    const [across, down] = this.closing;
    this.quad.material = this.spread;
    let source = this.mask;
    for (const [i, to] of [across, down, across, down].entries()) {
      const { uniforms } = this.spread;
      uniforms.source.value = source.texture;
      (uniforms.step.value as THREE.Vector2).set(i % 2 ? 0 : reach / this.size.x, i % 2 ? reach / this.size.y : 0);
      uniforms.shrink.value = i < 2 ? 0 : 1;
      renderer.setRenderTarget(to);
      renderer.render(this.quad, this.camera);
      source = to;
    }
  }

  private drawFlat(renderer: OutlineRenderer, target: THREE.Object3D, camera: THREE.Camera): void {
    const worn: [Drawable, Drawable['material']][] = [];
    target.traverse((o) => {
      const d = o as Drawable;
      if (!d.material) return;
      worn.push([d, d.material]);
      const solid = d instanceof THREE.Mesh;
      const flat = (m: THREE.Material) => (solid && m.visible && !m.transparent ? this.flatFor(m) : unseen);
      d.material = Array.isArray(d.material) ? d.material.map(flat) : flat(d.material);
    });
    renderer.render(target, camera);
    for (const [d, material] of worn) d.material = material;
  }

  /** A plain stand-in for a material that keeps its cut-outs (leaf cards) and the sides it draws. */
  private flatFor(source: THREE.Material): THREE.MeshBasicMaterial {
    const { map = null, alphaMap = null, alphaTest, side } = source as THREE.MeshBasicMaterial;
    const cut = alphaTest > 0;
    const key = [cut ? map?.uuid : '', cut ? alphaMap?.uuid : '', alphaTest, side].join();
    let material = this.flat.get(key);
    if (!material) {
      material = new THREE.MeshBasicMaterial({ map: cut ? map : null, alphaMap: cut ? alphaMap : null, alphaTest, side, fog: false });
      this.flat.set(key, material);
    }
    return material;
  }

  dispose(): void {
    for (const t of [this.mask, ...this.closing]) t.dispose();
    this.spread.dispose();
    this.rim.dispose();
    this.quad.geometry.dispose();
    for (const m of this.flat.values()) m.dispose();
  }
}
