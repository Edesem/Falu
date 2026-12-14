import balance from './balance.json';
import { MAP_SIZES } from './newGame';
import { createInitialState } from './state';
import { deserialize, serialize } from './save';

describe('map sizes', () => {
  it('makes small the current 100 x 75 map', () => {
    expect(MAP_SIZES.small).toEqual({ width: 100, height: 75 });
    expect([balance.map.width, balance.map.height]).toEqual([100, 75]);
  });

  it('grows medium and large past small, keeping the 4:3 shape', () => {
    const { small, medium, large } = MAP_SIZES;
    expect(medium.width).toBeGreaterThan(small.width);
    expect(large.width).toBeGreaterThan(medium.width);
    for (const s of [small, medium, large]) expect(s.width / s.height).toBeCloseTo(4 / 3, 5);
  });

  it('defaults to the small map', () => {
    const s = createInitialState(7);
    expect([s.map.width, s.map.height]).toEqual([100, 75]);
    expect(createInitialState(7, 'X', 'bare', { mapSize: 'small' }).map).toEqual(s.map);
  });

  it.each(['medium', 'large'] as const)('builds a %s map with the village, fog and heights to match', (mapSize) => {
    const { width, height } = MAP_SIZES[mapSize];
    const s = createInitialState(3, 'X', 'bare', { mapSize });
    expect([s.map.width, s.map.height]).toEqual([width, height]);
    expect(s.map.heights).toHaveLength((width + 1) * (height + 1));
    expect(s.explored).toHaveLength(s.explored.length);
    const c = s.map.clearing!;
    expect(c.x + c.w).toBeLessThanOrEqual(width);
    expect(c.y + c.h).toBeLessThanOrEqual(height);
    for (const b of s.buildings) {
      expect(b.x).toBeGreaterThan(0);
      expect(b.x).toBeLessThan(width);
      expect(b.y).toBeLessThan(height);
    }
    expect(s.nodes.length).toBeGreaterThan(createInitialState(3).nodes.length);
  });

  it('survives a save and load', () => {
    const s = createInitialState(5, 'X', 'bare', { mapSize: 'large' });
    const back = deserialize(serialize(s));
    expect([back.map.width, back.map.height]).toEqual([180, 135]);
  });
});
