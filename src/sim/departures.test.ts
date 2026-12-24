import balance from './balance.json';
import { departingCarts, outermost } from './departures';
import { pointInObb } from './geom';
import { blockedAt } from './pathfinding';
import { deserialize, serialize } from './save';
import { inSolid } from './solid';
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

  it('keeps the ox out of houses and plots where the way turns', () => {
    for (let seed = 1; seed <= 6; seed++) {
      const s = createInitialState(seed, 'Test');
      for (const f of activeFamilies(s)) leave(s, f);
      s.day += 1;
      for (let frac = 0; frac < 0.2; frac += 0.001)
        for (const { at, heading } of departingCarts(s, frac))
          // The ox's muzzle, and halfway along the shafts.
          for (const ahead of [balance.departure.reach, balance.departure.reach / 2]) {
            const [x, y] = [at[0] + heading[0] * ahead, at[1] + heading[1] * ahead];
            expect(inSolid(s.buildings, x, y), `seed ${seed} at ${frac}`).toBe(false);
            expect(s.plots.some((p) => pointInObb([x, y], p)), `seed ${seed} at ${frac}`).toBe(false);
          }
    }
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

describe('the way the cart takes', () => {
  /** The morning after, on a bare map with these streets; the family's door stays where it was. */
  function onStreets(paths: { points: [number, number][]; built?: number }[], ponds: number[] = [], lake: [number, number][][] = []) {
    const s = createInitialState(3, 'Test');
    const f = activeFamilies(s)[0];
    const house = houseOf(s, f)!;
    s.buildings = [house];
    s.plots = [];
    s.nodes = [];
    s.map.regions = ponds.map((x) => ({ kind: 'pond' as const, points: [[x - 1, 0], [x + 1, 0], [x + 1, 80], [x - 1, 80]] as [number, number][] }));
    s.map.regions.push(...lake.map((points) => ({ kind: 'pond' as const, points })));
    s.map.streams = [];
    Object.assign(s.map, { width: 80, height: 80 });
    Object.assign(house, { x: 40, y: 43, rot: 0 });
    s.map.paths = paths.map((p, i) => ({ id: 900 + i, width: 0.7, ...p }));
    leave(s, f);
    s.day += 1;
    return s;
  }

  const drive = (s: GameState) => {
    const at: [number, number][] = [];
    for (let frac = 0; frac < 1; frac += 0.002) {
      const [cart] = departingCarts(s, frac);
      if (cart) at.push(cart.at);
    }
    return at;
  };

  it('does not follow a street that is only planned', () => {
    const s = onStreets([
      { points: [[30, 40], [50, 40]], built: 0 },
      { points: [[30, 34], [50, 34]] },
    ]);
    expect(drive(s).at(-1)![1]).toBeCloseTo(34, 0);
  });

  it('goes on from a side lane onto the street it joins', () => {
    const s = onStreets([
      { points: [[40, 40], [40, 30]] },
      { points: [[20, 30], [50, 30]] },
    ]);
    expect(drive(s).at(-1)![0]).toBeLessThan(28);
  });

  it('stops short of water past the end of the street', () => {
    const s = onStreets([{ points: [[34, 40], [44, 40]] }], [30, 48]);
    for (const [x, y] of drive(s)) expect(blockedAt(s, x, y)).toBe(false);
  });

  it('does not go the long way round to get on past the end of the street', () => {
    // A narrow arm of the lake just past the end, open ground beyond it, and a long way round.
    const s = onStreets([{ points: [[38, 40], [54, 40]] }], [], [[[55, 25], [56, 25], [56, 55], [55, 55]]]);
    for (const [x, y] of drive(s)) {
      expect(x).toBeLessThan(55);
      expect(Math.abs(y - 40)).toBeLessThan(4);
    }
  });

  it('takes a street it can walk to, not a nearer one across water', () => {
    const s = onStreets(
      [
        { points: [[46, 36], [46, 50]] },
        { points: [[20, 30], [38, 30]] },
      ],
      [43],
    );
    const at = drive(s);
    expect(at.length).toBeGreaterThan(0);
    for (const [x, y] of at) expect(blockedAt(s, x, y)).toBe(false);
  });

  it('keeps to the way it set out on, whatever is paved or built since', () => {
    const { s } = morningAfter();
    const before = departingCarts(s, 0.08);
    s.map.paths = [];
    expect(departingCarts(s, 0.08)).toEqual(before);
    expect(departingCarts(deserialize(serialize(s))!, 0.08)).toEqual(before);
  });

  it('rolls its wheels by the ground covered', () => {
    const { s } = morningAfter();
    const [a] = departingCarts(s, 0.01);
    const [b] = departingCarts(s, 0.012);
    expect(b.travelled - a.travelled).toBeCloseTo(gap(a.at, b.at), 2);
  });
});

describe('the end of the street the cart makes for', () => {
  const map = { width: 80, height: 80 };
  /** A way ending `inFromEdge` from the left edge, `length` long. */
  const way = (inFromEdge: number, length: number): [number, number][] => [[inFromEdge + length, 40], [inFromEdge, 40]];

  it('is the shortest way among those ending about as far out as the furthest', () => {
    const best = way(10, 30);
    const near = way(10.4, 20);
    const short = way(10.8, 10);
    expect(outermost(map, [best, near, short])).toBe(near);
    expect(outermost(map, [short, near, best])).toBe(near);
  });
});
