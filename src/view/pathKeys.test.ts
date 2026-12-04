import balance from '../sim/balance.json';
import { createInitialState } from '../sim/state';
import { groundSignature } from './ground';
import { pathTileKeys } from './pathKeys';

const { width, softEdge } = balance.paths;

function withPath(points: [number, number][]) {
  const s = createInitialState(2);
  s.map.paths = [{ id: 1, points, width }];
  return s;
}

describe('pathTileKeys', () => {
  it('is empty for tiles no path reaches and set for tiles it does', () => {
    const s = withPath([[10.5, 10.5], [14.5, 10.5]]);
    const keys = pathTileKeys(s.map);
    expect(keys).toHaveLength(s.map.width * s.map.height);
    expect(keys[10 * s.map.width + 12]).not.toBe('');
    expect(keys[10 * s.map.width + 12 + 1 * s.map.width]).not.toBe(''); // the soft edge reaches the next row
    expect(keys[20 * s.map.width + 3]).toBe('');
    expect(softEdge).toBeGreaterThan(0);
  });

  it('changes where a path moved and stays put elsewhere', () => {
    const a = pathTileKeys(withPath([[10.5, 10.5], [14.5, 10.5]]).map);
    const b = pathTileKeys(withPath([[10.5, 10.5], [14.5, 10.9]]).map);
    const W = 36;
    expect(a[10 * W + 13]).not.toBe(b[10 * W + 13]);
    expect(a[20 * W + 3]).toBe(b[20 * W + 3]);
  });
});

describe('groundSignature', () => {
  it('changes when a path bends a little, even if it covers the same tiles', () => {
    const a = withPath([[10.5, 10.5], [14.5, 10.5]]);
    const b = withPath([[10.5, 10.5], [14.5, 10.6]]);
    expect(groundSignature(a, 'summer')).not.toBe(groundSignature(b, 'summer'));
    expect(groundSignature(a, 'summer')).toBe(groundSignature(a, 'summer'));
  });
});
