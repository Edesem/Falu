import * as THREE from 'three';
import { addBuilding } from '../sim/building';
import balance from '../sim/balance.json';
import { createFullVillage, type GameState } from '../sim/state';
import { Geese, goosePose } from './geese';

function village(pens: number, geese: number): GameState {
  const s = createFullVillage();
  s.explored.fill(1);
  for (let i = 0; i < pens; i++) addBuilding(s, 'goosePen', { x: 30 + 4 * i, y: 30, rot: 0.7 }, { done: true });
  s.products.geese = geese;
  return s;
}

const [w, h] = balance.buildings.goosePen.size;

describe('a goose in its pen', () => {
  const pen = { id: 7, x: 30, y: 30, rot: 0.7 };
  const times = Array.from({ length: 1200 }, (_, i) => i * 0.1);

  it('stays inside the turned pen, clear of every other goose', () => {
    for (const time of times) {
      const poses = Array.from({ length: balance.geese.perPen }, (_, i) => goosePose(pen, i, time));
      for (const p of poses) {
        const [dx, dy] = [p.x - pen.x, p.y - pen.y];
        expect(Math.abs(dx * Math.cos(pen.rot) + dy * Math.sin(pen.rot))).toBeLessThan(w / 2 - 0.1);
        expect(Math.abs(dy * Math.cos(pen.rot) - dx * Math.sin(pen.rot))).toBeLessThan(h / 2 - 0.1);
      }
      for (let i = 0; i < poses.length; i++) for (let j = 0; j < i; j++) expect(Math.hypot(poses[i].x - poses[j].x, poses[i].y - poses[j].y)).toBeGreaterThan(0.1);
    }
  });

  it('is never under the hut’s roof or in the trough', () => {
    // As `goosePen` in `buildings.ts` sets them, with half a goose to spare.
    const flat = { id: 3, x: 0, y: 0, rot: 0 };
    for (const time of times) {
      for (let i = 0; i < balance.geese.perPen; i++) {
        const { x, y } = goosePose(flat, i, time);
        expect(x < -0.2 && y > 0.12).toBe(false);
        expect(x > 0.2 && y < -0.29).toBe(false);
      }
    }
  });

  it('turns round gradually, never in a frame', () => {
    for (let id = 1; id <= 12; id++) {
      for (let i = 0; i < balance.geese.perPen; i++) {
        let was = goosePose({ ...pen, id }, i, 0).heading;
        for (let f = 1; f < 3600; f++) {
          const now = goosePose({ ...pen, id }, i, f / 60).heading;
          expect(Math.abs(Math.atan2(Math.sin(now - was), Math.cos(now - was)))).toBeLessThan(0.05);
          was = now;
        }
      }
    }
  });

  it('wanders without a jump', () => {
    let was = goosePose(pen, 2, 0);
    let moved = 0;
    for (let i = 1; i < 2000; i++) {
      const now = goosePose(pen, 2, i / 60);
      const step = Math.hypot(now.x - was.x, now.y - was.y);
      expect(step).toBeLessThan(0.005);
      moved += step;
      was = now;
    }
    expect(moved).toBeGreaterThan(0.3);
  });
});

describe('the geese drawn', () => {
  const drawn = (s: GameState, dt = 0) => {
    const geese = new Geese();
    geese.update(s, dt);
    return geese;
  };

  it('are as many as the whole birds in store, up to what the pens hold', () => {
    expect(drawn(village(1, 0)).mesh.count).toBe(0);
    expect(drawn(village(1, 3.8)).mesh.count).toBe(3);
    expect(drawn(village(1, 20)).mesh.count).toBe(6);
    expect(drawn(village(2, 9)).mesh.count).toBe(9);
    expect(drawn(village(0, 5)).mesh.count).toBe(0);
  });

  it('are one draw, shared among the pens', () => {
    const { mesh } = drawn(village(2, 4));
    expect(mesh.isInstancedMesh).toBe(true);
    const at = new THREE.Matrix4();
    const xs = [0, 1, 2, 3].map((i) => (mesh.getMatrixAt(i, at), new THREE.Vector3().setFromMatrixPosition(at).x));
    expect(xs.filter((x) => x < 32)).toHaveLength(2);
    mesh.geometry.computeBoundingBox();
    expect(mesh.geometry.boundingBox!.max.y).toBeCloseTo(0.12, 1);
  });

  it('are not seen under fog', () => {
    const s = village(1, 4);
    s.explored.fill(0);
    expect(drawn(s).mesh.count).toBe(0);
  });

  it('carry on from where they were after a save', () => {
    const s = village(1, 2);
    const before = drawn(s, 30);
    const after = new Geese();
    after.restore(before.kept());
    after.update(s, 0);
    expect(Array.from(after.mesh.instanceMatrix.array)).toEqual(Array.from(before.mesh.instanceMatrix.array));
    after.restore(undefined); // a new game, or an older save
    after.update(s, 0);
    expect(after.kept()).toBe(30);
  });

  it('stand still while the game is paused', () => {
    const s = village(1, 1);
    const geese = drawn(s, 1);
    const read = () => {
      const at = new THREE.Matrix4();
      geese.mesh.getMatrixAt(0, at);
      return at.elements.join();
    };
    const before = read();
    geese.update(s, 0);
    expect(read()).toBe(before);
    geese.update(s, 1);
    expect(read()).not.toBe(before);
  });
});
