import { forestNote } from './forestOutlook';
import { startSeason } from './seasons';
import { createInitialState, type GameState } from './state';

function game(trees: { id: number; x: number; amount: number }[], cutters: number, hut = true): GameState {
  const s = createInitialState(1, 'Test');
  s.nodes = trees.map((t) => ({ kind: 'tree' as const, y: 11, ...t }));
  if (hut) s.buildings.push({ id: 900, kind: 'woodcutterHut', x: 10, y: 10, w: 1, h: 1, rot: 0, done: true } as never);
  for (const v of s.villagers.slice(0, cutters)) v.job = 'woodcutter';
  return s;
}

describe('forest note in the season summary', () => {
  it('says nothing without woodcutters or a hut', () => {
    expect(forestNote(game([{ id: 1, x: 10, amount: 30 }], 0))).toBeNull();
    expect(forestNote(game([{ id: 1, x: 10, amount: 30 }], 1, false))).toBeNull();
  });

  it('says how long the wood lasts when it is running low', () => {
    expect(forestNote(game([{ id: 1, x: 10, amount: 30 }], 1))).toMatch(/last about 1 season/i);
  });

  it('says when the trees nearby are all gone', () => {
    expect(forestNote(game([{ id: 1, x: 10, amount: 0 }], 1))).toMatch(/no trees|run out/i);
  });

  it('is on the summary only when the wood is running low', () => {
    const s = game([{ id: 1, x: 10, amount: 30 }], 1);
    startSeason(s);
    expect(s.summary?.forest).toMatch(/last about/i);
    const calm = game(Array.from({ length: 200 }, (_, i) => ({ id: i + 1, x: 10 + i * 0.01, amount: 33 })), 1);
    startSeason(calm);
    expect(calm.summary?.forest).toBeUndefined();
  });

  it('speaks for the worst hut, but only says the trees ran out when every hut is dry', () => {
    const s = game([{ id: 1, x: 10, amount: 30 }, { id: 2, x: 60, amount: 0 }], 2);
    s.buildings.push({ id: 901, kind: 'woodcutterHut', x: 60, y: 10, w: 1, h: 1, rot: 0, done: true } as never);
    s.nodes[1].y = 11;
    s.nodes.push(...Array.from({ length: 5 }, (_, i) => ({ id: 10 + i, kind: 'tree' as const, x: 10 + i * 0.1, y: 11, amount: 30 })));
    s.nodes = s.nodes.filter((n) => n.id !== 1);
    expect(forestNote(s)).toMatch(/last about 1 season/i);
  });

  it('says a hut has no trees left, not that its wood will last a while, though another hut has plenty', () => {
    const s = game(Array.from({ length: 200 }, (_, i) => ({ id: i + 1, x: 10 + i * 0.01, amount: 33 })), 2);
    s.buildings.push({ id: 901, kind: 'woodcutterHut', x: 60, y: 10, w: 1, h: 1, rot: 0, done: true } as never);
    expect(forestNote(s)).toMatch(/hut has no trees left/i);
    expect(forestNote(s)).not.toMatch(/last about/i);
  });
});
