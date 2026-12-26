import * as THREE from 'three';
import type { GameMap } from '../sim/map';
import type { GameState } from '../sim/state';
import { fogGrid } from '../sim/fog';
import { surfaceHeight } from '../sim/terrain';

/** One byte per fog cell: 255 where the ground has been seen, 0 where it has not. */
export function fogMask(s: Pick<GameState, 'explored'>): Uint8Array {
  return Uint8Array.from(s.explored, (v) => (v ? 255 : 0));
}

/** How high above the land each of the fog's layers floats. Look-only constants (layers, density), deliberately not balance numbers. */
const LAYERS = [0.7, 1.7, 2.7];

const vertex = /* glsl */ `
  varying vec2 vWorld;
  void main() {
    vWorld = position.xz;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }
`;

const fragment = /* glsl */ `
  uniform sampler2D mask;
  uniform vec2 size;
  uniform vec3 color;
  uniform float time;
  uniform float density;
  varying vec2 vWorld;
  float hash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
  float noise(vec2 p) {
    vec2 i = floor(p), f = fract(p);
    f = f * f * (3.0 - 2.0 * f);
    return mix(mix(hash(i), hash(i + vec2(1, 0)), f.x), mix(hash(i + vec2(0, 1)), hash(i + vec2(1, 1)), f.x), f.y);
  }
  void main() {
    float seen = texture2D(mask, vWorld / size).r;
    // Ragged, drifting edge: the noise pushes the seen/unseen boundary around so it never reads as a grid.
    float n = noise(vWorld * 0.7 + vec2(time * 0.05, -time * 0.03)) * 0.6 + noise(vWorld * 1.9 - time * 0.04) * 0.4;
    float cover = 1.0 - smoothstep(0.35, 0.8, seen + (n - 0.5) * 0.45);
    float a = cover * density * (0.8 + 0.2 * n);
    if (a < 0.003) discard;
    gl_FragColor = vec4(color * (0.94 + 0.06 * n), a);
  }
`;

export interface FogLayer {
  group: THREE.Group;
  /** The mask texture (one byte per fog cell, 255 seen), which the grass reads to keep off unexplored ground. */
  mask: THREE.DataTexture;
  /** Redraws the fog from the explored flags. Cheap: one small texture upload. */
  update: (s: Pick<GameState, 'explored'>) => void;
  /** Tints the fog to the sky's haze colour and dims it at night. */
  setLook: (color: string, brightness: number) => void;
  animate: (t: number) => void;
  dispose: () => void;
}

/**
 * A dense mist lying over the land that has not been explored: a few translucent sheets that follow the terrain,
 * all painted from one low-resolution mask of the fog cells. Linear filtering and noise in the shader soften the edge.
 * Nothing under the fog needs to be drawn at all (see `applyFog` on trees, `hiddenByFog` for objects, and the fog mask the grass shader reads),
 * so the sheets only have to look thick.
 */
export function buildFog(map: GameMap, s: Pick<GameState, 'explored'>): FogLayer {
  const { cols, rows } = fogGrid(map);
  const texture = new THREE.DataTexture(fogMask(s), cols, rows, THREE.RedFormat, THREE.UnsignedByteType);
  texture.magFilter = THREE.LinearFilter;
  texture.minFilter = THREE.LinearFilter;
  texture.wrapS = texture.wrapT = THREE.ClampToEdgeWrapping;
  texture.needsUpdate = true;
  const group = new THREE.Group();
  group.name = 'fog';
  const M = 10; // the mist carries on past the map's edge, over the hills
  const material = new THREE.ShaderMaterial({
    uniforms: {
      mask: { value: texture },
      size: { value: new THREE.Vector2(map.width, map.height) },
      color: { value: new THREE.Color('#dfe6e6') },
      time: { value: 0 },
      density: { value: 0.9 },
    },
    vertexShader: vertex,
    fragmentShader: fragment,
    transparent: true,
    depthWrite: false,
    fog: false,
  });
  const geometries: THREE.BufferGeometry[] = [];
  LAYERS.forEach((lift, k) => {
    const w = map.width + 2 * M;
    const h = map.height + 2 * M;
    const geo = new THREE.PlaneGeometry(w, h, Math.round(w / 2), Math.round(h / 2));
    geo.rotateX(-Math.PI / 2);
    geo.translate(map.width / 2, 0, map.height / 2);
    const pos = geo.attributes.position as THREE.BufferAttribute;
    for (let i = 0; i < pos.count; i++) {
      const x = Math.min(map.width, Math.max(0, pos.getX(i)));
      const z = Math.min(map.height, Math.max(0, pos.getZ(i)));
      pos.setY(i, surfaceHeight(map, x, z) + lift);
    }
    geometries.push(geo);
    const mesh = new THREE.Mesh(geo, material);
    mesh.renderOrder = 10 + k;
    mesh.raycast = () => {}; // clicks go through to what is below
    mesh.frustumCulled = false;
    group.add(mesh);
  });
  return {
    group,
    mask: texture,
    update(state) {
      (texture.image.data as Uint8Array).set(fogMask(state));
      texture.needsUpdate = true;
    },
    setLook(color, brightness) {
      material.uniforms.color.value.set(color).multiplyScalar(brightness);
    },
    animate(t) {
      material.uniforms.time.value = t;
    },
    dispose() {
      geometries.forEach((g) => g.dispose());
      material.dispose();
      texture.dispose();
    },
  };
}
