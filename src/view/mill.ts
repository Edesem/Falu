import * as THREE from 'three';
import { cyl, geo, mat, part } from './materials';
import { mergeStatic } from './mergeStatic';

/**
 * The mill, drawn at the size of a real tower mill: a tower about 6 m high (1.1 units, where a grown-up is 0.345),
 * with a door a grown-up walks through, and four sails about 5 m long that turn.
 */

const PLINTH = '#8d8478';
const DARK_WOOD = '#4a3220';
const TOWER_BASE = 0.5;
const TOWER_TOP = 0.36;
const TOWER_Y = 0.12;
const TOWER_H = 1.1;
/** The hub the sails turn on, in front of the cap. */
const HUB = new THREE.Vector3(0, 1.3, -0.5);
const SAIL_LENGTH = 0.95;
/** Radians per second: a lazy turn. */
const SAIL_SPEED = 0.5;

/** The tower's radius at height y above the ground. */
function towerRadius(y: number): number {
  const f = Math.min(1, Math.max(0, (y - TOWER_Y) / TOWER_H));
  return TOWER_BASE + (TOWER_TOP - TOWER_BASE) * f;
}

/** A whitewashed round tower on a stone foot, a thatched cap, a door at the front and four sails on a hub. */
export function buildMill(g: THREE.Group, roof: THREE.Material): void {
  part(g, cyl(TOWER_BASE + 0.06, TOWER_BASE + 0.1, TOWER_Y, 16), mat(PLINTH, { map: 'stone' }), 0, TOWER_Y / 2, 0);
  part(g, cyl(TOWER_TOP, TOWER_BASE, TOWER_H, 16), mat('#ece3d0', { map: 'plaster' }), 0, TOWER_Y + TOWER_H / 2, 0);
  // A dark band under the cap, and the cap itself.
  const topY = TOWER_Y + TOWER_H;
  part(g, cyl(TOWER_TOP + 0.03, TOWER_TOP + 0.03, 0.05, 16), mat(DARK_WOOD), 0, topY, 0);
  part(g, geo('millCap', () => new THREE.ConeGeometry(0.44, 0.5, 16)), roof, 0, topY + 0.27, 0);
  // The door, framed in stone, with a step. The front faces -z.
  const doorZ = -(towerRadius(0.3) * Math.cos(Math.PI / 16)) - 0.005;
  part(g, new THREE.BoxGeometry(0.22, 0.425, 0.03), mat(PLINTH, { map: 'stone' }), 0, TOWER_Y + 0.2125, doorZ + 0.01);
  part(g, new THREE.BoxGeometry(0.17, 0.385, 0.03), mat(DARK_WOOD, { map: 'planks' }), 0, TOWER_Y + 0.1925, doorZ - 0.005).name = 'door';
  part(g, new THREE.BoxGeometry(0.26, 0.04, 0.1), mat(PLINTH, { map: 'stone' }), 0, 0.02, doorZ - 0.05);
  // Two small windows up the tower.
  for (const y of [0.7, 0.98]) {
    const r = towerRadius(y) * Math.cos(Math.PI / 16);
    part(g, new THREE.BoxGeometry(0.07, 0.1, 0.02), mat('#2c3a4a', { rough: 0.25 }), 0, y, -r - 0.003);
  }
  // The shaft the sails sit on, running out of the cap.
  part(g, cyl(0.04, 0.04, 0.2, 8), mat('#6b4a2e'), HUB.x, HUB.y, HUB.z + 0.08, [Math.PI / 2, 0, 0]);

  const sails = new THREE.Group();
  sails.name = 'sails';
  sails.position.copy(HUB).add(new THREE.Vector3(0, 0, -0.04));
  // Merged on its own below, so it stays one piece the view can turn.
  sails.userData.mergeUnit = true;
  const wood = mat('#6b4a2e', { map: 'planks' });
  const cloth = mat('#d8ceb4', { side: THREE.DoubleSide });
  part(sails, cyl(0.06, 0.06, 0.06, 10), wood, 0, 0, 0, [Math.PI / 2, 0, 0]);
  for (let i = 0; i < 4; i++) {
    const a = (i * Math.PI) / 2;
    const rx = Math.sin(a);
    const ry = Math.cos(a);
    // The stock: a long spar from the hub outwards. The frame is the cloth's rails.
    part(sails, new THREE.BoxGeometry(0.05, SAIL_LENGTH, 0.035), wood, rx * (SAIL_LENGTH / 2), ry * (SAIL_LENGTH / 2), 0, [0, 0, -a]);
    // The canvas beside the stock, from a third of the way out to the tip.
    const mid = SAIL_LENGTH * 0.65;
    part(sails, new THREE.BoxGeometry(0.2, SAIL_LENGTH * 0.6, 0.012), cloth, rx * mid + ry * 0.11, ry * mid - rx * 0.11, 0.004, [0, 0, -a]);
    for (const k of [0.25, 0.45, 0.65, 0.85]) part(sails, new THREE.BoxGeometry(0.22, 0.012, 0.016), wood, rx * SAIL_LENGTH * k + ry * 0.11, ry * SAIL_LENGTH * k - rx * 0.11, 0, [0, 0, -a]);
  }
  g.add(sails);
  mergeStatic(sails);
  g.userData.sails = sails;
}

/** Sets the sails' turn for time `t` (seconds). The model is frozen, so the new matrix is made by hand. */
export function turnSails(root: THREE.Object3D, t: number): void {
  const sails = root.getObjectByName('sails');
  if (!sails) return;
  sails.rotation.z = -t * SAIL_SPEED;
  sails.updateMatrix();
  sails.matrixWorldNeedsUpdate = true;
}
