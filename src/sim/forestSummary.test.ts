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

  it('says how long the wood lasts when cutting outpaces regrowth', () => {
    expect(forestNote(game([{ id: 1, x: 10, amount: 30 }], 1))).toMatch(/grows back/i);
  });

  it('says when the trees nearby are all gone', () => {
    expect(forestNote(game([{ id: 1, x: 10, amount: 0 }], 1))).toMatch(/no trees|run out/i);
  });

  it('is on the summary only when the forest is shrinking', () => {
    const s = game([{ id: 1, x: 10, amount: 30 }], 1);
    startSeason(s);
    expect(s.summary?.forest).toMatch(/grows back/i);
    const calm = game(Array.from({ length: 200 }, (_, i) => ({ id: i + 1, x: 10 + i * 0.01, amount: 20 })), 1);
    startSeason(calm);
    expect(calm.summary?.forest).toBeUndefined();
  });
});
