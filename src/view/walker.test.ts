import { createWalkers, WALK_SPEED } from './walker';

describe('walkers', () => {
  it('snaps to the target the first time a villager is seen', () => {
    const w = createWalkers();
    expect(w.step(1, [5, 7], 0.016, 1)).toEqual([5, 7]);
  });

  it('follows continuous small target motion exactly', () => {
    const w = createWalkers();
    w.step(1, [0, 0], 0.016, 1);
    for (let i = 1; i <= 50; i++) expect(w.step(1, [i * 0.01, 0], 0.016, 1)).toEqual([i * 0.01, 0]);
  });

  it('walks at a bounded speed after the target jumps, then arrives', () => {
    const w = createWalkers();
    w.step(1, [0, 0], 0.016, 1);
    let p = w.step(1, [10, 0], 0.1, 1);
    expect(p[0]).toBeGreaterThan(0);
    expect(p[0]).toBeLessThanOrEqual(WALK_SPEED * 0.1 + 1e-9);
    let steps = 0;
    while (p[0] < 10 && steps++ < 1000) {
      const prev = p[0];
      p = w.step(1, [10, 0], 0.1, 1);
      expect(p[0] - prev).toBeLessThanOrEqual(WALK_SPEED * 0.1 + 1e-9);
    }
    expect(p).toEqual([10, 0]);
    // Back to exact following.
    expect(w.step(1, [10.02, 0], 0.016, 1)).toEqual([10.02, 0]);
  });

  it('tracks a moving target after a jump', () => {
    const w = createWalkers();
    w.step(1, [0, 0], 0.016, 1);
    w.step(1, [10, 0], 0.1, 1);
    let p: [number, number] = [0, 0];
    for (let i = 0; i < 2000; i++) p = w.step(1, [10 + i * 0.001, 0], 0.1, 1);
    expect(p[0]).toBeCloseTo(10 + 1999 * 0.001, 5);
  });

  it('keeps walking toward a jumped target while the game is paused', () => {
    const w = createWalkers();
    w.step(1, [0, 0], 0.016, 0);
    const p = w.step(1, [10, 0], 0.1, 0);
    expect(p[0]).toBeGreaterThan(0);
    expect(p[0]).toBeLessThanOrEqual(WALK_SPEED * 0.1 + 1e-9);
    let q = p;
    for (let i = 0; i < 100; i++) q = w.step(1, [10, 0], 0.1, 0);
    expect(q).toEqual([10, 0]);
  });

  it('still follows small continuous target motion while paused', () => {
    const w = createWalkers();
    w.step(1, [0, 0], 0.016, 0);
    expect(w.step(1, [0.3, 0], 0.016, 0)).toEqual([0.3, 0]);
  });

  it('heads for the latest target after several jumps while paused', () => {
    const w = createWalkers();
    w.step(1, [0, 0], 0.016, 0);
    w.step(1, [10, 0], 0.1, 0);
    w.step(1, [0, 10], 0.1, 0);
    const p = w.step(1, [0, 10], 0.1, 0);
    expect(p[1]).toBeGreaterThan(0);
  });

  it('walks over to the jumped target once the game resumes, faster at higher speed', () => {
    const a = createWalkers();
    a.step(1, [0, 0], 0.016, 0);
    a.step(1, [10, 0], 0.1, 0);
    const normal = a.step(1, [10, 0], 0.1, 1)[0];
    expect(normal).toBeGreaterThan(0);
    const b = createWalkers();
    b.step(1, [0, 0], 0.016, 10);
    expect(b.step(1, [10, 0], 0.1, 10)[0]).toBeGreaterThan(normal);
  });

  it('forget() makes the next sighting snap again', () => {
    const w = createWalkers();
    w.step(1, [0, 0], 0.016, 1);
    w.forget(1);
    expect(w.step(1, [30, 30], 0.016, 1)).toEqual([30, 30]);
  });

  it('follows fast schedule motion exactly at top speed and low frame rate', () => {
    const w = createWalkers();
    w.step(1, [0, 0], 0.25, 10);
    for (let i = 1; i <= 20; i++) expect(w.step(1, [i * 12, 0], 0.25, 10)).toEqual([i * 12, 0]);
  });

  it('still walks a 15 unit jump at low frame rate and arrives in a sensible time', () => {
    const w = createWalkers();
    w.step(1, [0, 0], 0.25, 1);
    let p = w.step(1, [15, 0], 0.25, 1);
    expect(p[0]).toBeLessThan(15);
    let seconds = 0.25;
    while (p[0] < 15 && seconds < 30) {
      p = w.step(1, [15, 0], 0.25, 1);
      seconds += 0.25;
    }
    expect(p).toEqual([15, 0]);
    expect(seconds).toBeLessThan(10);
  });
});

describe('isWalking', () => {
  it('is true while a jumped target is being walked to, false once there', () => {
    const w = createWalkers();
    w.step(1, [0, 0], 0.016, 1);
    expect(w.isWalking(1)).toBe(false);
    w.step(1, [10, 0], 0.016, 1);
    expect(w.isWalking(1)).toBe(true);
    for (let i = 0; i < 1000; i++) w.step(1, [10, 0], 0.016, 1);
    expect(w.isWalking(1)).toBe(false);
  });

  it('walks the way it is given to a jumped target, not straight through what is between', () => {
    const w = createWalkers((from, to) => [from, [from[0], 5], [to[0], 5], to]);
    w.step(1, [0, 0], 0.016, 1);
    const seen: [number, number][] = [];
    for (let i = 0; i < 200 && (i === 0 || w.isWalking(1)); i++) seen.push(w.step(1, [10, 0], 0.1, 1));
    expect(seen.at(-1)).toEqual([10, 0]);
    // Up and over: never near the straight line between the two, away from its ends.
    for (const [x, y] of seen) if (x > 1 && x < 9) expect(y).toBeGreaterThan(4);
  });
});
