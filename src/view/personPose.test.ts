import { ACTIVITIES } from './activity';
import { blendPose, cadence, carry, legRise, poseFor, walkPose, workPose, type Pose } from './personPose';

const SAMPLES = Array.from({ length: 48 }, (_, i) => (i / 48) * Math.PI * 2);

describe('the walk', () => {
  it('bends the knee of the leg that swings forward and keeps the standing one nearly straight', () => {
    const knees = SAMPLES.map((p) => walkPose(p, false).kneeR);
    expect(Math.max(...knees)).toBeGreaterThan(0.6);
    expect(Math.min(...knees)).toBeLessThan(0.2);
    expect(Math.min(...knees)).toBeGreaterThanOrEqual(0); // knees never bend backwards
  });

  it('swings each arm against the leg on its side', () => {
    const p = walkPose(Math.PI / 2, false);
    expect(Math.sign(p.hipR)).toBe(-Math.sign(p.armR - walkPose(0, false).armR));
    expect(Math.sign(p.hipR)).toBe(-Math.sign(p.hipL));
  });

  it('steps faster at a faster pace, but never in a blur', () => {
    expect(cadence(1.2, 1)).toBeGreaterThan(cadence(0.2, 1) - 1e-9);
    expect(cadence(100, 1)).toBeLessThanOrEqual(2.2 * Math.PI * 2);
  });
});

describe('every activity', () => {
  it.each([...ACTIVITIES])('%s moves, repeats smoothly and never bends a joint the wrong way', (a) => {
    let prev: Pose | undefined;
    let moved = 0;
    for (let t = 0; t < 12; t += 1 / 60) {
      const p = poseFor(a, t, 3, false);
      for (const k of ['kneeR', 'kneeL', 'elbowR', 'elbowL'] as const) expect(p[k]).toBeGreaterThanOrEqual(0);
      if (prev)
        for (const k of Object.keys(p) as (keyof Pose)[]) {
          const step = Math.abs(p[k] - prev[k]);
          expect(step, `${k} at ${t}`).toBeLessThan(0.45);
          moved = Math.max(moved, step);
        }
      prev = p;
    }
    expect(moved).toBeGreaterThan(0);
  });
});

describe('carrying tools', () => {
  it('holds a fishing rod upright at rest, so it does not reach into the ground', () => {
    const p = poseFor('rest', 0, 3, false, 'rod');
    // The rod points on from the forearm: past a half turn from hanging means up.
    expect(Math.cos(p.armR + p.elbowR + p.wrist)).toBeLessThan(-0.9);
  });

  it('puts long tools over the shoulder on the road and swings short ones with the arm', () => {
    const w = walkPose(1, false);
    expect(carry(w, 'staff').elbowR).toBeGreaterThan(1.5);
    expect(carry(w, 'short')).toEqual(w);
  });
});

describe('helpers', () => {
  it('blends from one pose to another', () => {
    const a = workPose('chop', 0, 1);
    const b = workPose('pick', 0, 1);
    expect(blendPose(a, b, 0).lean).toBeCloseTo(a.lean);
    expect(blendPose(a, b, 1).lean).toBeCloseTo(b.lean);
    expect(blendPose(a, b, 0.5).lean).toBeCloseTo((a.lean + b.lean) / 2);
  });

  it('lowers the body when both legs bend, so the feet stay on the ground', () => {
    expect(legRise(0, 0, 0, 0, true)).toBeCloseTo(0);
    expect(legRise(0.5, 1, 0.5, 1, true)).toBeLessThan(-0.01);
    expect(legRise(0, 0, 0.9, 1.5, true)).toBeCloseTo(0); // one straight leg carries the weight
  });
});
