import { createInitialState } from '../sim/state';
import { fogGrid, reveal } from '../sim/fog';
import { buildFog, fogMask } from './fogLayer';

describe('fog layer mask', () => {
  it('has a texel per fog cell, bright where explored', () => {
    const s = createInitialState(1);
    const { cols, rows } = fogGrid(s.map);
    const mask = fogMask(s);
    expect(mask).toHaveLength(cols * rows);
    expect(mask.every((v, i) => v === (s.explored[i] ? 255 : 0))).toBe(true);
    reveal(s, s.map.width - 2, s.map.height - 2, 3);
    expect(fogMask(s)[rows * cols - 1]).toBe(255);
  });
});

describe('fog layer texture', () => {
  it('is the mask the grass reads, redrawn by update', () => {
    const s = createInitialState(1);
    const fog = buildFog(s.map, s);
    const data = fog.mask.image.data as Uint8Array;
    const version = fog.mask.version;
    expect(Array.from(data)).toEqual(Array.from(fogMask(s)));
    reveal(s, s.map.width - 2, s.map.height - 2, 3);
    fog.update(s);
    expect(Array.from(data)).toEqual(Array.from(fogMask(s)));
    expect(fog.mask.version).toBeGreaterThan(version);
    fog.dispose();
  });
});
