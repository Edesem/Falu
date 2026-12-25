import { addBuilding } from '../sim/building';
import type { Pt } from '../sim/geom';
import { bareWorld } from '../sim/testing/testPose';
import { MINIMAP_COLORS, MINIMAP_SCALE, renderMinimap } from '../ui/minimapRender';
import { buildingKey, type BuildingLook } from './buildings';
import { groundFeatures } from './groundFeatures';
import { removeTarget } from './removeTarget';

/** An L with its upper right taken out. */
const L: Pt[][] = [[[8, 8], [11, 8], [11, 14], [17, 14], [17, 17], [8, 17]]];
const corner: Pt = [15, 10];
const arm: Pt = [9, 10];

function lField(done = true) {
  const s = bareWorld();
  const b = addBuilding(s, 'field', { x: 12.5, y: 12.5, rot: 0 }, { done });
  Object.assign(b, { w: 9, h: 9, shape: L });
  return { s, b };
}
const look = { season: 'summer' } as BuildingLook;

describe('the view of a drawn field follows its shape', () => {
  it('cancels a site only from a click inside it', () => {
    const { s, b } = lField(false);
    expect(removeTarget(s, ...arm)).toEqual({ type: 'cancelSite', buildingId: b.id });
    expect(removeTarget(s, ...corner)).toBeNull();
  });

  it('shows the shape, not the box, on the small map', () => {
    const { s } = lField();
    s.explored.fill(1);
    const img = renderMinimap(s);
    const px = ([x, y]: Pt) => [...img.data.slice((Math.floor(y * MINIMAP_SCALE) * img.width + Math.floor(x * MINIMAP_SCALE)) * 4).slice(0, 4)];
    expect(px(arm)).toEqual(MINIMAP_COLORS.building);
    expect(px(corner)).not.toEqual(MINIMAP_COLORS.building);
  });

  it('is drawn and painted again when redrawn within the same box', () => {
    const { s, b } = lField();
    const before = [buildingKey(b, look), groundFeatures(s).find((f) => f.id === `building:${b.id}`)!.hash];
    b.shape = [L[0].map(([x, y]): Pt => [x === 11 ? 12 : x, y])];
    expect(buildingKey(b, look)).not.toBe(before[0]);
    expect(groundFeatures(s).find((f) => f.id === `building:${b.id}`)!.hash).not.toBe(before[1]);
  });
});
