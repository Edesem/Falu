import { PerspectiveCamera, Vector3 } from 'three';
import type { Job, Villager } from '../sim/state';
import { blowLands, workPose } from './personPose';
import { listenerAt, workSoundOf } from './workSounds';

const vil = (job: Job): Villager => ({ id: 1, familyId: 1, name: 'János', age: 30, job, skills: {} });

describe('the sound of a villager’s work', () => {
  it('follows the trade: axe, pick, builder’s hammer or anvil', () => {
    expect(workSoundOf(vil('woodcutter'), 'chop')).toBe('chop');
    expect(workSoundOf(vil('miner'), 'chop')).toBe('mine');
    expect(workSoundOf(vil('builder'), 'hammer')).toBe('build');
    expect(workSoundOf(vil('smith'), 'hammer')).toBe('smith');
  });

  it('counts a direct order over the job', () => {
    const task = (t: object) => ({ ...vil('farmer'), task: t }) as Villager;
    expect(workSoundOf(task({ type: 'gather', kind: 'stone' }), 'chop')).toBe('mine');
    expect(workSoundOf(task({ type: 'gather', kind: 'tree' }), 'chop')).toBe('chop');
    expect(workSoundOf(task({ type: 'build' }), 'hammer')).toBe('build');
  });

  it('is silent for quiet work and rest', () => {
    for (const a of ['rest', 'fish', 'tend', 'craft', 'pick', 'dance'] as const) expect(workSoundOf(vil('woodcutter'), a)).toBeNull();
  });
});

describe('the moment a blow lands', () => {
  it.each(['chop', 'hammer'] as const)('%s lands once a stroke, when the arm is at its lowest', (a) => {
    const lands: number[] = [];
    const dt = 1 / 60;
    for (let t = 100; t < 112; t += dt) if (blowLands(a, t, t + dt, 5)) lands.push(t + dt);
    const gap = lands[1] - lands[0];
    expect(gap).toBeGreaterThan(1);
    expect(gap).toBeLessThan(2.5);
    for (let i = 1; i < lands.length; i++) expect(lands[i] - lands[i - 1]).toBeCloseTo(gap, 1);
    let lowest = Infinity;
    for (let t = 100; t < 104; t += dt) lowest = Math.min(lowest, workPose(a, t, 5).armR);
    expect(workPose(a, lands[0], 5).armR).toBeCloseTo(lowest, 1);
    expect(workPose(a, lands[0] - 0.12, 5).armR).toBeGreaterThan(lowest + 0.2);
  });

  it('keeps neighbours out of step', () => {
    const first = (id: number) => { for (let t = 0; ; t += 1 / 60) if (blowLands('chop', t, t + 1 / 60, id)) return t; };
    expect(Math.abs(first(1) - first(2))).toBeGreaterThan(0.1);
  });

  it('says nothing for a pose without blows, or after a long gap', () => {
    expect(blowLands('fish', 0, 0.4, 1)).toBe(false);
    expect(blowLands('chop', 0, 60, 1)).toBe(false);
  });
});

describe('where the player listens from', () => {
  it('is the point the camera looks at, with left and right as on the screen', () => {
    const camera = new PerspectiveCamera(42, 1.6);
    const target = new Vector3(20, 1, 30);
    camera.position.set(26, 9, 38);
    camera.lookAt(target);
    camera.updateMatrixWorld();
    const l = listenerAt(camera, target);
    expect([l.x, l.y]).toEqual([20, 30]);
    expect(l.distance).toBeCloseTo(camera.position.distanceTo(target));
    const seen = new Vector3(20 + l.right[0], 1, 30 + l.right[1]).project(camera);
    expect(seen.x).toBeGreaterThan(0.05);
    expect(Math.hypot(...l.right)).toBeCloseTo(1);
  });
});
