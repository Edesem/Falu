import { PathStroke, snapEnds, truncateAt, type Pt } from './pathInput';

const opts = { leash: 1, minSpacing: 0.5, simplifyEpsilon: 0.3, snapRadius: 1 };

function noise(i: number): number {
  // deterministic pseudo-noise in [-0.2, 0.2]
  return (((i * 7919) % 41) / 40 - 0.5) * 0.4;
}

function distToLine(p: Pt, a: Pt, b: Pt): number {
  const dx = b.x - a.x, dy = b.y - a.y;
  return Math.abs((p.x - a.x) * dy - (p.y - a.y) * dx) / Math.hypot(dx, dy);
}

describe('PathStroke', () => {
  it('turns a jittered straight drag into points near the ideal line', () => {
    const s = new PathStroke(opts);
    s.pointer({ x: 0, y: 0 });
    for (let i = 1; i <= 100; i++) s.pointer({ x: i * 0.2, y: noise(i) });
    const c = s.control();
    expect(c.length).toBeGreaterThanOrEqual(2);
    for (const p of c) expect(distToLine(p, { x: 0, y: 0 }, { x: 20, y: 0 })).toBeLessThan(0.1);
  });

  it('keeps the pen a leash behind a fast cursor', () => {
    const s = new PathStroke(opts);
    s.pointer({ x: 0, y: 0 });
    s.pointer({ x: 10, y: 0 });
    expect(s.pen.x).toBeCloseTo(9, 6);
    expect(s.pen.y).toBeCloseTo(0, 6);
  });

  it('does not move the pen inside the leash', () => {
    const s = new PathStroke(opts);
    s.pointer({ x: 0, y: 0 });
    s.pointer({ x: 0.5, y: 0 });
    expect(s.pen).toEqual({ x: 0, y: 0 });
  });

  it('respects minSpacing between trail points', () => {
    const s = new PathStroke({ ...opts, simplifyEpsilon: 0 });
    for (let i = 0; i <= 100; i++) s.pointer({ x: i * 0.1, y: 0 });
    const t = s.trail;
    for (let i = 1; i < t.length; i++) {
      expect(Math.hypot(t[i].x - t[i - 1].x, t[i].y - t[i - 1].y)).toBeGreaterThanOrEqual(0.5 - 1e-9);
    }
  });

  it('shift mode gives first and last point only', () => {
    const s = new PathStroke(opts);
    for (let i = 0; i <= 50; i++) s.pointer({ x: i * 0.2, y: Math.sin(i) });
    s.setShiftStraight(true);
    const c = s.control();
    expect(c).toHaveLength(2);
    expect(c[0]).toEqual({ x: 0, y: 0 });
  });

  it('finish returns control points and cancel empties', () => {
    const s = new PathStroke(opts);
    for (let i = 0; i <= 20; i++) s.pointer({ x: i * 0.3, y: 0 });
    expect(s.finish().length).toBeGreaterThanOrEqual(2);
    s.cancel();
    expect(s.control()).toEqual([]);
    expect(s.trail).toEqual([]);
  });

  it('is deterministic', () => {
    const run = () => {
      const s = new PathStroke(opts);
      for (let i = 0; i <= 60; i++) s.pointer({ x: i * 0.2, y: noise(i) });
      return s.finish();
    };
    expect(run()).toEqual(run());
  });
});

describe('snapEnds', () => {
  const target = [[{ x: 0, y: -5 }, { x: 0, y: 5 }]];
  it('moves an end within radius onto the polyline', () => {
    const r = snapEnds([{ x: 0.5, y: 1 }, { x: 5, y: 1 }, { x: 20, y: 0 }], target, 1);
    expect(r[0].x).toBeCloseTo(0);
    expect(r[0].y).toBeCloseTo(1);
    expect(r[1]).toEqual({ x: 5, y: 1 });
    expect(r[2]).toEqual({ x: 20, y: 0 });
  });
  it('leaves far ends and does not mutate input', () => {
    const c = [{ x: 3, y: 0 }, { x: 9, y: 0 }];
    const r = snapEnds(c, target, 1);
    expect(r).toEqual(c);
    expect(snapEnds([], target, 1)).toEqual([]);
  });
});

describe('truncateAt', () => {
  const c = [{ x: 0, y: 0 }, { x: 10, y: 0 }, { x: 10, y: 10 }];
  it('cuts mid-segment', () => {
    const r = truncateAt(c, 15);
    expect(r).toHaveLength(3);
    expect(r[0]).toEqual(c[0]);
    expect(r[2].x).toBeCloseTo(10);
    expect(r[2].y).toBeCloseTo(5);
  });
  it('shortens and keeps start', () => {
    const r = truncateAt(c, 4);
    expect(r).toHaveLength(2);
    expect(r[1].x).toBeCloseTo(4);
  });
  it('returns everything when cut is beyond the end', () => {
    expect(truncateAt(c, 100)).toEqual(c);
  });
});
