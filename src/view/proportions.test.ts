// @vitest-environment jsdom
import { HOUSE_SCALE } from './buildings';
import { ADULT_HEIGHT } from './scale';
import { BUSH_HEIGHT } from './bushes';
import { treeHeight } from './treeSpecies';

/** A plain house's wall as drawn: about 2.75 m. */
const WALL = 0.38 * HOUSE_SCALE;
const adult = ADULT_HEIGHT;

describe('realistic proportions', () => {
  it('a grown-up stands about as high as a wall, not level with the roof beam of a giant', () => {
    // A 1.7 m person against a 2.75 m wall: a little over 0.6 of the wall.
    expect(adult / WALL).toBeGreaterThan(0.6);
    expect(adult / WALL).toBeLessThan(0.8);
  });

  it('a berry bush reaches about a grown-up\'s chest to head, not above them', () => {
    expect(BUSH_HEIGHT).toBeGreaterThan(adult * 0.5);
    expect(BUSH_HEIGHT).toBeLessThan(adult * 1.1);
  });

  it('even the smallest mature tree is well over four grown-ups high (about 8 m)', () => {
    for (const sp of ['spruce', 'oak'] as const) expect(0.9 * treeHeight(sp, 'medium')).toBeGreaterThan(adult * 4.5);
  });
});
