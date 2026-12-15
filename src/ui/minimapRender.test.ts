import { WITH_LAKE } from '../sim/testing/lakeGame';
import { createInitialState } from '../sim/state';
import { MINIMAP_COLORS, MINIMAP_SCALE, renderMinimap } from './minimapRender';

const px = (img: { data: Uint8ClampedArray; width: number }, x: number, y: number) => {
  const i = (Math.floor(y * MINIMAP_SCALE) * img.width + Math.floor(x * MINIMAP_SCALE)) * 4;
  return [...img.data.slice(i, i + 4)];
};

describe('renderMinimap', () => {
  it('covers the whole map at MINIMAP_SCALE pixels a unit', () => {
    const s = createInitialState(1, 'T', 'bare', WITH_LAKE);
    const img = renderMinimap(s);
    expect(img.width).toBe(Math.ceil(s.map.width * MINIMAP_SCALE));
    expect(img.height).toBe(Math.ceil(s.map.height * MINIMAP_SCALE));
  });

  it('paints fog black, whatever lies under it', () => {
    const s = createInitialState(1, 'T', 'bare', WITH_LAKE);
    s.explored.fill(0);
    const img = renderMinimap(s);
    for (let i = 0; i < img.data.length; i += 4) expect([...img.data.slice(i, i + 4)]).toEqual([0, 0, 0, 255]);
  });

  it('shows ponds, clay, trees and buildings on explored ground', () => {
    const s = createInitialState(1, 'T', 'bare', WITH_LAKE);
    s.explored.fill(1);
    s.nodes = [{ id: 1, kind: 'tree', x: 5.5, y: 5.5, amount: 3 }];
    const img = renderMinimap(s);
    const pond = s.map.regions.find((r) => r.kind === 'pond')!;
    const c = pond.points.reduce((t, p) => [t[0] + p[0] / pond.points.length, t[1] + p[1] / pond.points.length], [0, 0]);
    expect(px(img, c[0], c[1])).toEqual(MINIMAP_COLORS.pond);
    expect(px(img, 5.5, 5.5)).toEqual(MINIMAP_COLORS.tree);
    const house = s.buildings.find((b) => b.kind === 'house')!;
    expect(px(img, house.x, house.y)).toEqual(MINIMAP_COLORS.building);
  });

  it('keeps unexplored ground black next to explored ground', () => {
    const s = createInitialState(1, 'T', 'bare', WITH_LAKE);
    s.explored.fill(1);
    s.explored[0] = 0;
    const img = renderMinimap(s);
    expect(px(img, 0.5, 0.5)).toEqual([0, 0, 0, 255]);
    expect(px(img, s.map.width - 0.5, s.map.height - 0.5)[3]).toBe(255);
    expect(px(img, s.map.width - 0.5, s.map.height - 0.5)).not.toEqual([0, 0, 0, 255]);
  });

  it('draws rivers and creeks in the water colour, and nothing of them under the fog', () => {
    const s = createInitialState(1, 'T', 'bare', WITH_LAKE);
    s.explored.fill(1);
    s.nodes = [];
    s.map.paths = [];
    s.map.streams = [
      { kind: 'river', points: [[60, 40], [60, 50], [60, 60]], widths: [2, 2, 2], levels: [0, 0, 0] },
      { kind: 'creek', points: [[80, 40], [80, 50], [80, 60]], widths: [0.5, 0.5, 0.5], levels: [0, 0, 0] },
    ];
    const img = renderMinimap(s);
    expect(px(img, 60, 50)).toEqual(MINIMAP_COLORS.pond);
    expect(px(img, 80, 50)).toEqual(MINIMAP_COLORS.pond);
    expect(px(img, 70, 50)).not.toEqual(MINIMAP_COLORS.pond);
    // A river drawn as wide as it runs there: narrow at the source, wide at the mouth.
    s.map.streams = [{ kind: 'river', points: [[10, 50], [30, 50], [50, 50]], widths: [1, 1, 4], levels: [0, 0, 0] }];
    const tapered = renderMinimap(s);
    expect(px(tapered, 10, 51.2)).not.toEqual(MINIMAP_COLORS.pond);
    expect(px(tapered, 50, 51.8)).toEqual(MINIMAP_COLORS.pond);
    s.explored.fill(0);
    expect(px(renderMinimap(s), 60, 50)).toEqual([0, 0, 0, 255]);
  });
});
