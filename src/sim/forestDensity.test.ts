import { generateMap } from './map';
import { generateNodes } from './nodes';

const SEEDS = Array.from({ length: 40 }, (_, i) => i + 1);

describe('forest density', () => {
  it('averages at least 0.135 trees per unit of map (a little above the old 0.117)', () => {
    const covers = SEEDS.map((s) => {
      const map = generateMap(s);
      return generateNodes(map, s).filter((n) => n.kind === 'tree').length / (map.width * map.height);
    });
    const mean = covers.reduce((a, b) => a + b, 0) / covers.length;
    expect(mean).toBeGreaterThan(0.135);
  }, 60_000);
});
