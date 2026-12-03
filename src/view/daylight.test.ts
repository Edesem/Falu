import { DAYS_PER_CYCLE, daylight, timeOfDay } from './daylight';

describe('day and night', () => {
  it('turns one full cycle every few game days, wrapping smoothly', () => {
    expect(timeOfDay(0, 0)).toBeCloseTo(timeOfDay(DAYS_PER_CYCLE, 0));
    expect(timeOfDay(1, 0)).toBeCloseTo(timeOfDay(0, 1));
    const t = timeOfDay(3, 0.5);
    expect(t).toBeGreaterThanOrEqual(0);
    expect(t).toBeLessThan(1);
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

  it('has shorter days in winter than in summer', () => {
    const lit = (season: 'winter' | 'summer') => {
      let n = 0;
      for (let i = 0; i < 100; i++) if (daylight(i / 100, season).sun > 0) n++;
      return n;
    };
    expect(lit('winter')).toBeLessThan(lit('summer'));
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
