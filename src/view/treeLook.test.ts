import { treeLook } from './treeLook';

describe('tree look', () => {
  it('draws a stump as a short trunk with no crown', () => {
    const l = treeLook('stump');
    expect(l.crown).toBeLessThan(0.01);
    expect(l.trunkHeight).toBeLessThan(0.5);
  });
  it('grows from sapling through young to mature', () => {
    const [a, b, c] = (['sapling', 'young', 'mature'] as const).map((s) => treeLook(s).crown);
    expect(a).toBeLessThan(b);
    expect(b).toBeLessThan(c);
    expect(c).toBe(1);
  });
});
