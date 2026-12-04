import { createKeyedMemo, createScratch, fillRect, treeSignature } from './paintCache';

describe('createScratch', () => {
  it('hands back the same buffer for the same size and a new one when the size changes', () => {
    const scratch = createScratch();
    const a = scratch.get(100);
    expect(scratch.get(100)).toBe(a);
    const b = scratch.get(200);
    expect(b).not.toBe(a);
    expect(b.length).toBe(200);
  });
});

describe('fillRect', () => {
  it('fills only the rectangle, clamped to the buffer', () => {
    const buf = new Float32Array(5 * 4).fill(9);
    fillRect(buf, 5, { x0: 1, y0: 1, x1: 3, y1: 3 }, 0);
    expect([...buf]).toEqual([
      9, 9, 9, 9, 9,
      9, 0, 0, 9, 9,
      9, 0, 0, 9, 9,
      9, 9, 9, 9, 9,
    ]);
    fillRect(buf, 5, { x0: -2, y0: 2, x1: 99, y1: 99 }, 1);
    expect([...buf.slice(10)]).toEqual(Array(10).fill(1));
    expect(buf[6]).toBe(0);
  });
});

describe('createKeyedMemo', () => {
  it('rebuilds only when the key changes', () => {
    const memo = createKeyedMemo<number>();
    let builds = 0;
    const build = () => ++builds;
    expect(memo.get('a', build)).toBe(1);
    expect(memo.get('a', build)).toBe(1);
    expect(memo.get('b', build)).toBe(2);
    expect(builds).toBe(2);
  });
});

describe('treeSignature', () => {
  const tree = (id: number, amount = 5) => ({ id, kind: 'tree' as const, x: id, y: id, amount });
  const stone = { id: 99, kind: 'stone' as const, x: 0, y: 0, amount: 3 };
  it('ignores other nodes and amounts, and changes when the set of trees does', () => {
    const base = treeSignature([tree(1), tree(2), stone]);
    expect(treeSignature([tree(1, 0), tree(2, 50), { ...stone, amount: 0 }])).toBe(base);
    expect(treeSignature([tree(1)])).not.toBe(base);
    expect(treeSignature([tree(1), tree(3)])).not.toBe(base);
    expect(treeSignature([tree(2), tree(1)])).not.toBe(base);
  });
});
