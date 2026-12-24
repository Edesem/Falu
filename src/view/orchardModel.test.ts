// @vitest-environment jsdom
import { addBuilding } from '../sim/building';
import { slotPoint } from '../sim/slots';
import { createInitialState } from '../sim/state';
import { buildingModelUnmerged } from './buildings';

HTMLCanvasElement.prototype.getContext = (() => null) as never;

it('leaves the growers’ spots clear of the orchard’s trees', () => {
  const s = createInitialState(1, 'x');
  const b = addBuilding(s, 'orchard', { x: 10, y: 10, rot: 0 }, { done: true });
  const trees = buildingModelUnmerged(s, b, { season: 'summer', inhabited: true, festive: false, familyColor: '#3b6ea5' }).getObjectByName('trees')!;
  for (const slot of [0, 1]) {
    const at = slotPoint(b, slot);
    for (const part of trees.children) expect(Math.hypot(part.position.x - (at[0] - b.x), part.position.z - (at[1] - b.y))).toBeGreaterThan(0.2);
  }
});
