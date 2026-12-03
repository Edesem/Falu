import { dirtyTileBox } from './dirtyBox';

describe('which part of the ground to repaint', () => {
  const W = 6;
  const H = 5;
  const base = 'm'.repeat(W * H).split('');

  it('repaints everything the first time', () => {
    expect(dirtyTileBox(undefined, base, W, H)).toEqual({ x0: 0, y0: 0, x1: W, y1: H });
  });

  it('repaints nothing when nothing changed', () => {
    expect(dirtyTileBox(base, [...base], W, H)).toBeNull();
  });

  it('repaints a changed tile and one tile around it, for the ragged borders', () => {
    const next = [...base];
    next[2 * W + 3] = 's';
    expect(dirtyTileBox(base, next, W, H)).toEqual({ x0: 2, y0: 1, x1: 5, y1: 4 });
  });

  it('covers every changed tile and stays on the map', () => {
    const next = [...base];
    next[0] = 's';
    next[4 * W + 5] = 'p';
    expect(dirtyTileBox(base, next, W, H)).toEqual({ x0: 0, y0: 0, x1: W, y1: H });
  });

  it('repaints everything when the map size changed', () => {
    expect(dirtyTileBox(base.slice(1), base, W, H)).toEqual({ x0: 0, y0: 0, x1: W, y1: H });
  });
});
