import { MOTIFS, motifGrid, STITCHES } from './embroidery';

const palette = ['#b3261e', '#1c1a19', '#e8b923'];
const show = (grid: (string | null)[][]) => grid.map((row) => row.map((c) => (c === null ? '.' : palette.indexOf(c))).join('')).join('\n');

describe('embroidery motifs', () => {
  it.each(MOTIFS)('a %s is a square grid, the same left and right, in the palette’s colours', (motif) => {
    for (let seed = 0; seed < 20; seed++) {
      const grid = motifGrid(motif, seed, palette);
      expect(grid).toHaveLength(STITCHES);
      for (const row of grid) {
        expect(row).toHaveLength(STITCHES);
        expect(row, show(grid)).toEqual([...row].reverse());
        for (const c of row) if (c !== null) expect(palette).toContain(c);
      }
      const stitched = grid.flat().filter((c) => c !== null);
      // Enough to read as a figure, with cloth left around it.
      expect(stitched.length / STITCHES ** 2, show(grid)).toBeGreaterThan(0.2);
      expect(stitched.length / STITCHES ** 2, show(grid)).toBeLessThan(0.75);
      expect(new Set(stitched).size).toBeGreaterThanOrEqual(2);
      // No stray single stitches: each touches another, side or corner.
      grid.forEach((row, y) =>
        row.forEach((c, x) => {
          if (c === null) return;
          const near = [-1, 0, 1].flatMap((dy) => [-1, 0, 1].map((dx) => (dx || dy ? grid[y + dy]?.[x + dx] : null)));
          expect(near.some((n) => n !== null && n !== undefined), `${x},${y}\n${show(grid)}`).toBe(true);
        }),
      );
    }
  });

  it('leaves a pomegranate’s seeds as bare cloth when it is worked in one colour', () => {
    for (let seed = 0; seed < 20; seed++) {
      const grid = motifGrid('pomegranate', seed, ['#b3261e']);
      const coloured = motifGrid('pomegranate', seed, palette);
      const seeds = coloured.flatMap((row, y) => row.flatMap((c, x) => (c === palette[2] && y > 4 && y < 9 ? [[x, y]] : [])));
      expect(seeds.length).toBeGreaterThan(0);
      for (const [x, y] of seeds) expect(grid[y][x], `${x},${y} of seed ${seed}`).toBeNull();
    }
  });

  it('leaves a rosette’s centre open when it is worked in one colour, or it reads as a blot', () => {
    for (let seed = 0; seed < 20; seed++) expect(motifGrid('rosette', seed, ['#b3261e'])[6][6]).toBeNull();
  });

  it('turns a rosette the same every quarter', () => {
    for (let seed = 0; seed < 10; seed++) {
      const grid = motifGrid('rosette', seed, palette);
      const turned = grid.map((row, y) => row.map((_, x) => grid[STITCHES - 1 - x][y]));
      expect(turned).toEqual(grid);
    }
  });

  it('is the same from the same seed, and varies between seeds', () => {
    for (const motif of MOTIFS) {
      expect(motifGrid(motif, 7, palette)).toEqual(motifGrid(motif, 7, palette));
      expect(new Set(Array.from({ length: 12 }, (_, seed) => show(motifGrid(motif, seed, palette)))).size).toBeGreaterThan(1);
    }
    expect(new Set(MOTIFS.map((m) => show(motifGrid(m, 1, palette)))).size).toBe(MOTIFS.length);
  });
});
