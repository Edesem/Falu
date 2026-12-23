import balance from '../sim/balance.json';
import { GameStore } from '../sim/store';
import { celestialLight, clockHour, DAY_START_HOUR, daylight, EVENING_ENDS, fractionAt, skyColors, SUNSET_AT, timeOfDay } from './daylight';

const D = balance.daysPerSeason;
const SEASON_DAYS = [
  ['spring', 0],
  ['summer', D],
  ['autumn', 2 * D],
  ['winter', 3 * D],
] as const;
import { LOOKS } from './looks';
import { hoursOf } from '../sim/dayHours';
import type { Season } from '../sim/calendar';

describe('day and night', () => {
  it('turns one full day and night in every game day, wrapping smoothly', () => {
    for (const f of [0, 0.3, 0.75]) {
      expect(timeOfDay(0, f)).toBeCloseTo(timeOfDay(1, f));
      expect(timeOfDay(0, f)).toBeCloseTo(timeOfDay(7, f));
    }
    expect(timeOfDay(1, 0)).toBeCloseTo(timeOfDay(0, 1));
    const t = timeOfDay(3, 0.5);
    expect(t).toBeGreaterThanOrEqual(0);
    expect(t).toBeLessThan(1);
  });

  it('starts each game day in the morning and ends it with a short night', () => {
    expect(timeOfDay(4, 0) * 24).toBeCloseTo(DAY_START_HOUR);
    expect(daylight(timeOfDay(4, 0.25), 'spring').night).toBe(0);
    expect(daylight(timeOfDay(4, 0.97), 'spring').night).toBe(1);
  });

  const darkShare = (season: Season, day: number) => {
    const n = 1000;
    let dark = 0;
    for (let i = 0; i < n; i++) if (daylight(timeOfDay(day, i / n), season).night >= 0.5) dark++;
    return dark / n;
  };

  it('spends most of each game day in daylight, the night a short handover outside winter', () => {
    for (const [season, day] of SEASON_DAYS) expect(darkShare(season, day)).toBeLessThan(season === 'winter' ? 0.35 : 0.2);
  });

  it('keeps it dark for much longer in winter than in summer', () => {
    expect(darkShare('winter', 3 * D)).toBeGreaterThan(darkShare('summer', D) + 0.1);
  });

  it('ends the working day at sunset in every season', () => {
    for (const [season, day] of SEASON_DAYS) {
      expect(daylight(timeOfDay(day, hoursOf(season).leaveWork), season).sun).toBeGreaterThan(0.2);
      expect(daylight(timeOfDay(day, EVENING_ENDS), season).night).toBe(1);
    }
  });

  it('runs the clock from 08:00 to 08:00 the next morning, never backwards', () => {
    for (const [season] of SEASON_DAYS) {
      expect(clockHour(0, season)).toBeCloseTo(DAY_START_HOUR);
      expect(clockHour(1, season)).toBeCloseTo(DAY_START_HOUR + 24);
      for (let f = 0; f < 1; f += 0.01) expect(clockHour(f + 0.01, season)).toBeGreaterThan(clockHour(f, season));
    }
  });

  it('turns smoothly from the last day of one season into the first of the next', () => {
    const last = balance.daysPerSeason - 1;
    expect(timeOfDay(last, 1)).toBeCloseTo(timeOfDay(last + 1, 0));
    expect(timeOfDay(last, 0.999)).toBeCloseTo(timeOfDay(last + 1, 0), 1);
  });

  it('finds the fraction of the day at which the clock shows an hour', () => {
    for (const [season] of SEASON_DAYS) {
      for (const hour of [8, 9.5, 12, 15, 21.5, 23, 2, 7.9]) {
        const f = fractionAt(hour, season);
        expect(f).toBeGreaterThanOrEqual(0);
        expect(f).toBeLessThan(1);
        expect(clockHour(f, season) % 24).toBeCloseTo(hour % 24);
      }
    }
  });

  it('starts every game day in daylight in every season, so paused screens are never dark', () => {
    for (const season of ['spring', 'summer', 'autumn', 'winter'] as const) {
      const d = daylight(timeOfDay(10, 0), season);
      expect(d.night).toBe(0);
      expect(d.sun).toBeGreaterThan(0.3);
    }
  });

  it('turns the sky with the game clock', () => {
    const normal = new GameStore();
    normal.setSpeed('normal');
    normal.elapse((balance.secondsPerDay * 1000) / 8);
    expect(timeOfDay(normal.state.day, normal.dayFraction) * 24).toBeCloseTo(clockHour(normal.dayFraction, 'spring'));
  });

  it('gives winter a later sunrise and an earlier sunset than the other seasons', () => {
    const sun = (season: Season, hour: number) => daylight(hour / 24, season).sun;
    for (const season of ['spring', 'summer', 'autumn'] as const) {
      expect(clockHour(SUNSET_AT, season)).toBe(18.5);
      expect(sun(season, 6.5)).toBeGreaterThan(0.2);
      expect(sun(season, 17.5)).toBeGreaterThan(0.2);
    }
    expect(clockHour(hoursOf('winter').sunset, 'winter')).toBe(16.5);
    expect(sun('winter', 6.5)).toBe(0);
    expect(sun('winter', 17.5)).toBe(0);
  });

  it('starts a new game in the morning', () => {
    const d = daylight(timeOfDay(0, 0), 'spring');
    expect(d.night).toBe(0);
    expect(d.sun).toBeGreaterThan(0.3);
  });

  it('is brightest at noon and darkest at midnight', () => {
    const noon = daylight(0.5, 'summer');
    const midnight = daylight(0, 'summer');
    expect(noon.sun).toBeCloseTo(1);
    expect(noon.night).toBe(0);
    expect(midnight.sun).toBe(0);
    expect(midnight.night).toBe(1);
  });

  it('keeps the night bright enough to play', () => {
    expect(daylight(0, 'winter').ambient).toBeGreaterThanOrEqual(0.35);
  });

  it('puts the sun high at noon and below the horizon at midnight', () => {
    expect(daylight(0.5, 'summer').sunDir[1]).toBeGreaterThan(0.6);
    expect(daylight(0, 'summer').sunDir[1]).toBeLessThan(0);
  });

  it('glows warm at dawn and dusk but not at noon', () => {
    const season = 'autumn';
    const dusk = [0.7, 0.72, 0.74, 0.76, 0.78, 0.8].map((t) => daylight(t, season).warmth);
    expect(Math.max(...dusk)).toBeGreaterThan(0.5);
    expect(daylight(0.5, season).warmth).toBeLessThan(0.1);
  });

  it('changes gradually, never jumping between frames', () => {
    for (let i = 0; i < 400; i++) {
      const a = daylight(i / 400, 'spring');
      const b = daylight((i + 1) / 400, 'spring');
      expect(Math.abs(a.sun - b.sun)).toBeLessThan(0.08);
      expect(Math.abs(a.night - b.night)).toBeLessThan(0.08);
    }
  });
});

describe('sky colours through the day', () => {
  const lum = (hex: string) => {
    const n = parseInt(hex.slice(1), 16);
    return (n >> 16) * 0.3 + ((n >> 8) & 255) * 0.59 + (n & 255) * 0.11;
  };

  it('uses the season sky at noon', () => {
    expect(skyColors('summer', daylight(0.5, 'summer')).top).toBe(LOOKS.summer.skyTop);
  });

  it('darkens to a deep blue at night', () => {
    const night = skyColors('summer', daylight(0, 'summer'));
    expect(lum(night.top)).toBeLessThan(lum(LOOKS.summer.skyTop) * 0.4);
    expect(lum(night.fog)).toBeLessThan(lum(LOOKS.summer.fog) * 0.5);
  });

  it('turns the horizon orange at sunset', () => {
    let best = 0;
    for (let t = 0.7; t < 0.85; t += 0.005) {
      const h = skyColors('summer', daylight(t, 'summer')).horizon;
      const n = parseInt(h.slice(1), 16);
      best = Math.max(best, (n >> 16) - (n & 255));
    }
    expect(best).toBeGreaterThan(60);
  });
});

describe('sun and moon light', () => {
  it('never jumps in strength or swaps sun for moon while either is bright', () => {
    for (const season of ['spring', 'summer', 'autumn', 'winter'] as const)
      for (let i = 0; i < 2000; i++) {
        const a = celestialLight(daylight(i / 2000, season));
        const b = celestialLight(daylight((i + 1) / 2000, season));
        expect(Math.abs(a.sun - b.sun)).toBeLessThan(0.03);
        expect(Math.abs(a.moon - b.moon)).toBeLessThan(0.03);
        if (a.byMoon !== b.byMoon) expect(Math.max(a.sun, a.moon, b.sun, b.moon)).toBeLessThan(0.05);
      }
  });

  it('lights the village from the moon at midnight and the sun at noon', () => {
    expect(celestialLight(daylight(0, 'summer')).byMoon).toBe(true);
    expect(celestialLight(daylight(0.5, 'summer')).byMoon).toBe(false);
  });

  it('casts moonlight from where the moon is drawn, above the horizon', () => {
    const l = celestialLight(daylight(0.02, 'winter'));
    expect(l.dir[1]).toBeGreaterThan(0.2);
    expect(Math.hypot(...l.dir)).toBeCloseTo(1);
    expect(l.dir).toEqual(l.moonDir);
  });
});

describe('the moon through the short night', () => {
  it('holds still while the clock races from the end of the evening to morning, so its shadows do not spin', () => {
    for (const [season, day] of SEASON_DAYS) {
      const at = (f: number) => celestialLight(daylight(timeOfDay(day, f), season));
      const held = at(EVENING_ENDS).moonDir;
      for (let i = 0; i < 100; i++) {
        const l = at(EVENING_ENDS + ((0.9999 - EVENING_ENDS) * i) / 100);
        for (let k = 0; k < 3; k++) expect(l.moonDir[k]).toBeCloseTo(held[k]);
        if (l.byMoon) expect(l.dir).toEqual(l.moonDir);
      }
    }
  });

  it('still crosses the sky through the evening', () => {
    const at = (f: number) => celestialLight(daylight(timeOfDay(0, f), 'summer')).moonDir;
    expect(at(EVENING_ENDS)).not.toEqual(at(SUNSET_AT));
  });
});

describe('a raking midday sun', () => {
  it('keeps the noon sun well off the zenith so trees and fences throw long shadows', () => {
    const l = celestialLight(daylight(0.5, 'summer'));
    expect(l.byMoon).toBe(false);
    expect(l.dir[1]).toBeLessThanOrEqual(0.75);
    expect(Math.hypot(l.dir[0], l.dir[2])).toBeGreaterThan(0.6);
    expect(Math.hypot(...l.dir)).toBeCloseTo(1);
  });

  it('moves the shadow light smoothly through the day, noon included', () => {
    for (let i = 0; i < 2000; i++) {
      const a = celestialLight(daylight(0.2 + (0.6 * i) / 2000, 'summer'));
      const b = celestialLight(daylight(0.2 + (0.6 * (i + 1)) / 2000, 'summer'));
      if (a.byMoon || b.byMoon) continue;
      expect(Math.hypot(a.dir[0] - b.dir[0], a.dir[1] - b.dir[1], a.dir[2] - b.dir[2])).toBeLessThan(0.02);
    }
  });
});
