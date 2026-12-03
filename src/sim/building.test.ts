import { markPlot, placeStreet } from './building';
import { tileAt } from './map';
import { createInitialState, type GameState } from './state';

/** A free street tile at the east end of the starting street, and the free tile above it. */
function streetEnd(s: GameState): [number, number] {
  let x = 0;
  const y = 13;
  for (let i = 0; i < s.map.width; i++) if (tileAt(s.map, i, y)?.street) x = i;
  return [x, y];
}

describe('streets and plots', () => {
  it('a street can go on open meadow but not on the pond', () => {
    const s = createInitialState();
    expect(placeStreet(s, 20, 20)).toBeNull();
    expect(tileAt(s.map, 20, 20)!.street).toBe(true);
    const pond = s.map.tiles.findIndex((t) => t.terrain === 'pond');
    expect(placeStreet(s, pond % s.map.width, Math.floor(pond / s.map.width))).not.toBeNull();
  });

  it('a plot must start beside the street and reaches 3 tiles away from it', () => {
    const s = createInitialState();
    expect(markPlot(s, 20, 20)).not.toBeNull();
    const [x, y] = streetEnd(s);
    expect(markPlot(s, x, y + 1)).toBeNull();
    const plot = s.plots[s.plots.length - 1];
    expect(plot.tiles).toEqual([
      [x, y + 1],
      [x, y + 2],
      [x, y + 3],
    ]);
  });
});
