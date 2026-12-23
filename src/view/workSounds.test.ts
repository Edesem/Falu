import { PerspectiveCamera, Vector3 } from 'three';
import type { Job, Villager } from '../sim/state';
import { JOB_SPECS } from '../sim/jobs';
import { blowLands, workPose, type Pose } from './personPose';
import type { Activity } from './activity';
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

  it('gives every trade a sound of its own', () => {
    const trades = Object.keys(JOB_SPECS).filter((j) => j !== 'idle') as Job[];
    const sounds = trades.map((j) => workSoundOf(vil(j), j === 'musician' ? 'fiddle' : 'craft'));
    expect(sounds).not.toContain(null);
    expect(new Set(sounds).size).toBe(trades.length);
  });

  it('follows the bush or the sheep an order sends them to', () => {
    const task = (kind: string) => ({ ...vil('miner'), task: { type: 'gather', kind } }) as Villager;
    expect(workSoundOf(task('bush'), 'pick')).toBe('gather');
    expect(workSoundOf(task('sheep'), 'tend')).toBe('herd');
  });

  it('is silent at rest and in the dance, whatever the trade', () => {
    for (const a of ['rest', 'dance'] as const) for (const j of ['woodcutter', 'farmer', 'musician'] as const) expect(workSoundOf(vil(j), a)).toBeNull();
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

  /** The moments something is heard over a time, for one villager. */
  const moments = (a: Activity, seconds: number, seed = 5, share = 1) => {
    const found: number[] = [];
    const dt = 1 / 60;
    for (let i = 0; i < seconds * 60; i++) if (blowLands(a, 100 + i * dt, 100 + (i + 1) * dt, seed, share)) found.push(100 + (i + 1) * dt);
    return found;
  };
  /** How fast a part of the pose moves at a moment. */
  const pace = (a: 'reap' | 'pick' | 'craft' | 'fish', key: keyof Pose, t: number, seed = 5) => (workPose(a, t + 0.02, seed)[key] - workPose(a, t - 0.02, seed)[key]) / 0.04;

  it('a hoe lands like an axe', () => {
    const [t] = moments('hoe', 5);
    expect(workPose('hoe', t, 5).armR).toBeLessThan(workPose('hoe', t - 0.12, 5).armR - 0.1);
  });

  it('a sickle is heard as it is drawn back through the reeds', () => {
    const all = moments('reap', 20);
    expect(all.length).toBeGreaterThan(9);
    for (const t of all) expect(pace('reap', 'armR', t)).toBeLessThan(-0.3);
  });

  it('a gatherer is heard when either hand has reached the bush', () => {
    for (const t of moments('pick', 20)) {
      const { armR, armL } = workPose('pick', t, 5);
      expect(Math.max(armR, armL)).toBeGreaterThan(1.3);
    }
    expect(moments('pick', 24).length).toBeGreaterThan(18);
  });

  it('a fisher is heard only when the rod is lifted', () => {
    const all = moments('fish', 60);
    expect(all.length).toBeGreaterThan(4);
    expect(all.length).toBeLessThan(9);
    for (const t of all) expect(pace('fish', 'armR', t)).toBeGreaterThan(0.1);
  });

  it('a shepherd is heard only now and then', () => {
    const count = moments('tend', 120).length;
    expect(count).toBeGreaterThan(5);
    expect(count).toBeLessThan(13);
  });

  it('a craftsman is heard as the right hand pushes out, once a turn', () => {
    const all = moments('craft', 20);
    expect(all.length).toBeGreaterThan(8);
    expect(all.length).toBeLessThan(12);
    for (const t of all) expect(workPose('craft', t, 5).armR).toBeGreaterThan(0.64);
  });

  it('a fiddler is heard as the bow turns', () => {
    const bow = moments('fiddle', 10);
    expect(bow.length).toBeGreaterThan(14);
    for (const t of bow) expect(Math.abs(workPose('fiddle', t, 5).elbowR - 1.35)).toBeGreaterThan(0.33);
  });

  it('lets some strokes pass in silence, unevenly, when only a share is heard', () => {
    const all = moments('craft', 400), some = moments('craft', 400, 5, 0.5);
    expect(some.length).toBeGreaterThan(all.length * 0.35);
    expect(some.length).toBeLessThan(all.length * 0.65);
    for (const t of some) expect(all).toContain(t);
    const gaps = some.slice(1).map((t, i) => Math.round((t - some[i]) * 2));
    expect(new Set(gaps).size).toBeGreaterThan(2);
  });

  it('keeps neighbours out of step', () => {
    const first = (id: number) => { for (let t = 0; ; t += 1 / 60) if (blowLands('chop', t, t + 1 / 60, id)) return t; };
    expect(Math.abs(first(1) - first(2))).toBeGreaterThan(0.1);
  });

  it('says nothing for a pose without blows, or after a long gap', () => {
    for (let t = 0; t < 30; t += 0.4) for (const a of ['rest', 'dance'] as const) expect(blowLands(a, t, t + 0.4, 1)).toBe(false);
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
