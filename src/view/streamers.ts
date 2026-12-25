/** The May tree's ribbons: tied all through its crown and blown out to one side, fluttering more towards their ends. */
import * as THREE from 'three';
import { wind } from './crops';
import { markShared } from './materials';
import { hash2 } from './noise';

const COLOURS = ['#d8342c', '#2f7fd0', '#f2cf3a', '#f4f1e8', '#e88ab4', '#ee7a26', '#2f9a55', '#8a46a8'];
const RIBBONS = 110;
/** Stretches along each ribbon. */
const BENDS = 9;

let material: THREE.MeshStandardMaterial | undefined;

/** One material for all of them, kept for good; `uv.x` is how far along its ribbon a point is. */
function ribbonMaterial(): THREE.MeshStandardMaterial {
  if (material) return material;
  material = markShared(new THREE.MeshStandardMaterial({ roughness: 0.75, side: THREE.DoubleSide, vertexColors: true }));
  material.onBeforeCompile = (shader) => {
    shader.uniforms.uWind = wind;
    shader.vertexShader = shader.vertexShader.replace('#include <common>', '#include <common>\nuniform float uWind;').replace(
      '#include <begin_vertex>',
      `#include <begin_vertex>
      float phase = uWind * 5.0 - uv.x * 7.0 + uv.y * 40.0;
      transformed.y += (sin(phase) * 0.035 + sin(uWind * 1.3 + uv.y * 9.0) * 0.05) * uv.x;
      transformed.z += cos(phase * 0.8) * 0.045 * uv.x;`,
    );
  };
  material.customProgramCacheKey = () => 'may-ribbons';
  return material;
}

/** The ribbons of a May tree `tall` high, as one mesh. */
export function streamers(tall: number): THREE.Mesh {
  const at: number[] = [];
  const color: number[] = [];
  const uv: number[] = [];
  const index: number[] = [];
  const c = new THREE.Color();
  for (let i = 0; i < RIBBONS; i++) {
    const r = (k: number) => hash2(i, k, 505);
    // Tied somewhere in the crown, which is widest a third of the way up.
    const up = r(1);
    const reach = tall * 0.11 * Math.sin(Math.PI * (0.18 + 0.78 * up)) * Math.sqrt(r(2));
    const turn = r(3) * Math.PI * 2;
    const [x, y, z] = [Math.cos(turn) * reach, tall * (0.68 + 0.29 * up), Math.sin(turn) * reach];
    const long = 0.4 + 0.4 * r(4);
    const wide = 0.018 + 0.01 * r(5);
    const [side, drop, wave] = [(r(6) - 0.5) * 0.5, 0.1 + 0.22 * r(7), r(8) * 6];
    c.set(COLOURS[Math.floor(r(9) * COLOURS.length)]);
    const first = at.length / 3;
    for (let k = 0; k <= BENDS; k++) {
      const t = k / BENDS;
      const curl = Math.sin(t * 7 + wave) * 0.03 * t;
      const tilt = Math.sin(t * 5 + wave) * 0.9;
      const [px, py, pz] = [x + long * t, y - drop * t * t + curl, z + long * side * t + curl];
      const [dy, dz] = [(Math.cos(tilt) * wide) / 2, (Math.sin(tilt) * wide) / 2];
      at.push(px, py - dy, pz - dz, px, py + dy, pz + dz);
      color.push(c.r, c.g, c.b, c.r, c.g, c.b);
      uv.push(t, r(10), t, r(10));
      if (k) {
        const n = first + k * 2;
        index.push(n - 2, n - 1, n, n - 1, n + 1, n);
      }
    }
  }
  const shape = new THREE.BufferGeometry();
  shape.setAttribute('position', new THREE.Float32BufferAttribute(at, 3));
  shape.setAttribute('color', new THREE.Float32BufferAttribute(color, 3));
  shape.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  shape.setIndex(index);
  shape.computeVertexNormals();
  const mesh = new THREE.Mesh(shape, ribbonMaterial());
  mesh.name = 'ribbons';
  mesh.castShadow = true;
  mesh.userData.mergeUnit = true;
  return mesh;
}
