import { figureScale } from './people';
import { BUSH_HEIGHT } from './bushes';
import { treeHeight } from './treeSpecies';

/** A grown man is about 0.345 tall at figure scale 1 (feet to crown, see people.ts). A house wall is 0.38 tall and is about 2.4 m. */
const MAN = 0.345;
const WALL = 0.38;
const adult = MAN * figureScale(30);

describe('realistic proportions', () => {
  it('a grown-up stands about as high as a wall, not level with the roof beam of a giant', () => {
    // A 1.7 m person against a 2.4 m wall: roughly 0.7 of the wall.
    expect(adult / WALL).toBeGreaterThan(0.6);
    expect(adult / WALL).toBeLessThan(0.8);
  });

  it('a berry bush reaches about a grown-up\'s chest to head, not above them', () => {
    expect(BUSH_HEIGHT).toBeGreaterThan(adult * 0.5);
    expect(BUSH_HEIGHT).toBeLessThan(adult * 1.1);
  });

  it('even the smallest mature tree is at least six grown-ups high', () => {
    for (const sp of ['spruce', 'oak'] as const) expect(0.9 * treeHeight(sp, 'medium')).toBeGreaterThan(adult * 6);
  });
});
