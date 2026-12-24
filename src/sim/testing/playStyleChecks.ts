import { playStyle, type Crew } from './playStyles';

/**
 * Three years of one crew must keep everyone fed, warm and at home, and earn within one range, so that neither style
 * earns twice the other. Seed 6 runs every time; seed 3 repeats it on other land when `VITE_EVERY_SEED` is set.
 */
export function describeStyle(name: string, crew: Crew): void {
  describe(name, () => {
    for (const seed of import.meta.env.VITE_EVERY_SEED ? [6, 3] : [6]) {
      it(`makes a living over three years (seed ${seed})`, () => {
        const { coins, ...trouble } = playStyle(seed, crew);
        expect(trouble).toEqual({ hungryDays: 0, coldDays: 0, left: 0, unstaffed: 0 });
        expect(coins).toBeGreaterThan(6000);
        expect(coins).toBeLessThan(11000);
      }, 180_000);
    }
  });
}
