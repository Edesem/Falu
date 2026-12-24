import { treeLook } from './treeLook';

describe('tree look', () => {
  it('grows from sapling through young to mature', () => {
    const [a, b, c] = (['sapling', 'young', 'mature'] as const).map((s) => treeLook(s).crown);
    expect(a).toBeLessThan(b);
    expect(b).toBeLessThan(c);
    expect(c).toBe(1);
  });
});
