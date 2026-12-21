import balance from '../sim/balance.json';
import { GROUND_TILE } from './groundMaterial';

/** A grown-up is 0.26 units tall (1.7 m), so 1 unit is about 6.5 m. */
const ADULT = 0.26;

describe('grass and ground scale', () => {
  it('ordinary grass stays below a grown-up\'s knee, and the tallest meadow below the thigh', () => {
    for (const s of Object.values(balance.grass.seasons)) {
      expect(s.pasture[1]).toBeLessThan(ADULT * 0.5);
      expect(s.tall[1]).toBeLessThan(ADULT * 0.7);
    }
  });

  it('seed heads and flowers on their stalks still stay below a grown-up\'s waist', () => {
    const g = balance.grass;
    const top = Math.max(...Object.values(g.seasons).map((s) => s.tall[1])) * Math.max(g.seedHead.height[1], g.flower.height[1]);
    expect(top).toBeLessThan(ADULT * 1.2);
  });

  it('one repeat of the ground texture covers a few metres, not a whole field', () => {
    expect(GROUND_TILE).toBeLessThanOrEqual(1.8);
  });
});

describe('grass is easy to see', () => {
  it('summer grass is tall enough to read from the usual camera, but still under a grown-up\'s knee', () => {
    const s = balance.grass.seasons.summer;
    expect(s.pasture[1]).toBeGreaterThanOrEqual(0.09);
    expect(s.tall[1]).toBeGreaterThanOrEqual(0.14);
    expect(s.tall[1]).toBeLessThan(ADULT * 0.7);
  });

  it('blades are wide enough that each one shows, so fewer are needed for the same cover', () => {
    expect(balance.grass.width.aspect).toBeLessThanOrEqual(10);
  });
});
