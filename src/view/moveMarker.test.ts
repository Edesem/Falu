import { applyCommand } from '../sim/commands';
import { createFullVillage } from '../sim/state';
import { homePoint, walkable } from '../sim/orders';
import { isLongPress, moveMarkerAt } from './moveMarker';

describe('the move marker', () => {
  it('stands at the spot the selected villager was sent to', () => {
    const s = createFullVillage(1);
    const v = s.villagers.find((x) => x.age >= 20)!;
    expect(moveMarkerAt(s, { type: 'villager', id: v.id })).toBeNull();
    const [hx, hy] = homePoint(s, v);
    let spot: [number, number] = [hx, hy];
    for (let a = 0; !walkable(s, ...spot); a += 0.3) spot = [hx + Math.cos(a) * 4, hy + Math.sin(a) * 4];
    applyCommand(s, { type: 'orderVillager', villagerId: v.id, target: { type: 'point', x: spot[0], y: spot[1] } });
    expect(moveMarkerAt(s, { type: 'villager', id: v.id })).toEqual(spot);
    expect(moveMarkerAt(s, null)).toBeNull();
    expect(moveMarkerAt(s, { type: 'building', id: s.buildings[0].id })).toBeNull();
  });
});

describe('long press on a touch screen', () => {
  const down = { x: 10, y: 10, t: 0 };
  it('is a still touch held long enough', () => {
    expect(isLongPress(down, { x: 11, y: 10, t: 600 }, 'touch')).toBe(true);
    expect(isLongPress(down, { x: 11, y: 10, t: 200 }, 'touch')).toBe(false);
    expect(isLongPress(down, { x: 80, y: 10, t: 600 }, 'touch')).toBe(false);
    expect(isLongPress(down, { x: 11, y: 10, t: 600 }, 'mouse')).toBe(false);
    expect(isLongPress(null, { x: 11, y: 10, t: 600 }, 'touch')).toBe(false);
  });
});
