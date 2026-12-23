import balance from './balance.json';
import { departingCarts } from './departures';
import { deserialize, serialize } from './save';
import { activeFamilies, createInitialState, type GameState } from './state';
import { houseOf } from './needs';
import { leave } from './winter';

/** A new village whose one family has just moved away, seen on the morning after. */
function morningAfter(): { s: GameState; familyId: number; home: [number, number] } {
  const s = createInitialState(3, 'Test');
  const f = activeFamilies(s)[0];
  const house = houseOf(s, f)!;
  leave(s, f);
  s.day += 1;
  return { s, familyId: f.id, home: [house.x, house.y] };
}

const gap = (a: [number, number], b: [number, number]) => Math.hypot(a[0] - b[0], a[1] - b[1]);

describe('the cart of a family moving away', () => {
  it('sets off from their door the morning after and drives away', () => {
    const { s, familyId, home } = morningAfter();
    const [start] = departingCarts(s, 0);
    expect(start.familyId).toBe(familyId);
    expect(gap(start.at, home)).toBeLessThan(2);
    const [later] = departingCarts(s, 0.05);
    expect(gap(later.at, start.at)).toBeGreaterThan(2);
  });

  it('follows the street out of the village', () => {
    const { s, home } = morningAfter();
    let last: [number, number] = home;
    for (let frac = 0; frac < 1; frac += 0.005) last = departingCarts(s, frac)[0]?.at ?? last;
    expect(gap(last, home)).toBeGreaterThan(8);
  });

  it('is gone within the day, and not seen again', () => {
    const { s } = morningAfter();
    expect(departingCarts(s, 0.6)).toEqual([]);
    s.day += 1;
    expect(departingCarts(s, 0)).toEqual([]);
  });

  it('goes no further than the set distance', () => {
    const { s } = morningAfter();
    const days = balance.departure.maxDistance / (balance.orders.walkUnitsPerDay * balance.departure.pace);
    expect(departingCarts(s, days * 1.01)).toEqual([]);
  });

  it('is not sent for a family whose line has ended', () => {
    const { s, familyId } = morningAfter();
    s.families.find((f) => f.id === familyId)!.lineEnded = true;
    expect(departingCarts(s, 0)).toEqual([]);
  });

  it('starts at the barn for a family that never had a house', () => {
    const s = createInitialState(3, 'Test');
    const f = activeFamilies(s)[0];
    for (const b of s.buildings) if (b.familyId === f.id) b.familyId = undefined;
    leave(s, f);
    s.day += 1;
    expect(departingCarts(s, 0)).toHaveLength(1);
  });

  it('is still on its way after a save and load', () => {
    const { s } = morningAfter();
    const loaded = deserialize(serialize(s))!;
    expect(departingCarts(loaded, 0.03)).toEqual(departingCarts(s, 0.03));
  });
});
