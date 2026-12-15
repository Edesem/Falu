import type { Season } from '../sim/calendar';
import { FOG_RANGE, FOLIAGE, LOOKS } from './looks';

const DAY_SEASONS: Season[] = ['spring', 'summer', 'autumn'];
const ALL: Season[] = ['spring', 'summer', 'autumn', 'winter'];

const rgb = (hex: string) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255);
const luma = (hex: string) => {
  const [r, g, b] = rgb(hex);
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
};
/** How much bluer than red a colour is, 0..1. */
const coolness = (hex: string) => rgb(hex)[2] - rgb(hex)[0];

describe('lighting depth: sun against sky fill', () => {
  it('keeps the hemisphere fill well under the sun in spring, summer and autumn so shadow sides read dark', () => {
    for (const s of DAY_SEASONS) expect(LOOKS[s].hemiIntensity / LOOKS[s].sunIntensity).toBeLessThanOrEqual(0.3);
  });

  it('lets snow bounce more light than grass, yet still stay under the sun', () => {
    expect(LOOKS.winter.hemiIntensity).toBeGreaterThan(LOOKS.summer.hemiIntensity);
    expect(LOOKS.winter.hemiIntensity / LOOKS.winter.sunIntensity).toBeLessThanOrEqual(0.55);
  });

  it('darkens the ground bounce in the green seasons', () => {
    for (const s of DAY_SEASONS) expect(luma(LOOKS[s].hemiGround)).toBeLessThanOrEqual(0.3);
  });

  it('raises the sun enough to hold overall exposure', () => {
    for (const s of DAY_SEASONS) expect(LOOKS[s].sunIntensity + LOOKS[s].hemiIntensity).toBeGreaterThanOrEqual(3.2);
  });
});

describe('lighting depth: screen grade and contact shadows', () => {
  it('uses a punchy contrast in every season', () => {
    for (const s of ALL) expect(LOOKS[s].grade.contrast).toBeGreaterThanOrEqual(1.1);
  });

  it('reaches ambient occlusion at least a world unit so trees, huts and fences sit on the ground', () => {
    for (const s of ALL) expect(LOOKS[s].ao.radius).toBeGreaterThanOrEqual(1);
  });

  it('keeps the occlusion strong enough to show', () => {
    for (const s of ALL) expect(LOOKS[s].ao.intensity).toBeGreaterThanOrEqual(0.7);
  });
});

describe('lighting depth: aerial perspective', () => {
  it('turns distant land bluer rather than paler in the green seasons', () => {
    for (const s of ['spring', 'summer'] as const) expect(coolness(LOOKS[s].fog)).toBeGreaterThanOrEqual(0.2);
    expect(coolness(LOOKS.autumn.fog)).toBeGreaterThanOrEqual(0.1);
  });

  it('keeps the distance fog darker than the sky at the horizon, so it does not bleach the land', () => {
    for (const s of DAY_SEASONS) expect(luma(LOOKS[s].fog)).toBeLessThan(luma(LOOKS[s].skyHorizon));
  });

  it('starts the fog far enough out that the mid-ground stays clear', () => {
    expect(FOG_RANGE.near).toBeGreaterThanOrEqual(90);
    expect(FOG_RANGE.far).toBeGreaterThan(FOG_RANGE.near);
  });
});

describe('lighting depth: value layers', () => {
  it('makes the forest darker than the open meadow in every green season', () => {
    for (const s of DAY_SEASONS) {
      expect(luma(LOOKS[s].forestFloor)).toBeLessThan(luma(LOOKS[s].meadow) - 0.08);
      expect(luma(FOLIAGE[s].conifer)).toBeLessThan(luma(LOOKS[s].meadow) - 0.2);
    }
    // Autumn's yellow leaves are meant to glow, so only the green oaks are held under the meadow.
    for (const s of ['spring', 'summer'] as const) {
      for (const crown of FOLIAGE[s].broad ?? []) expect(luma(crown)).toBeLessThan(luma(LOOKS[s].meadow));
    }
  });
});
