import balance from './balance.json';
import { calendarOf, formatDate, SEASONS, YEAR_DAYS } from './calendar';

describe('calendar', () => {
  it('has a year of one season length per season, and year 2 starts on its last day + 1', () => {
    expect(YEAR_DAYS).toBe(SEASONS.length * balance.daysPerSeason);
    expect(calendarOf(YEAR_DAYS - 1).year).toBe(1);
    expect(calendarOf(YEAR_DAYS)).toEqual({ year: 2, season: 'spring', dayOfSeason: 1 });
  });

  it('starts in spring of year 1 on day 1', () => {
    expect(calendarOf(0)).toEqual({ year: 1, season: 'spring', dayOfSeason: 1 });
  });

  it('moves to summer after one season length', () => {
    expect(calendarOf(balance.daysPerSeason)).toEqual({ year: 1, season: 'summer', dayOfSeason: 1 });
  });

  it('reaches winter after three seasons and year 2 after four', () => {
    const D = balance.daysPerSeason;
    expect(calendarOf(3 * D).season).toBe('winter');
    expect(calendarOf(4 * D - 1)).toEqual({ year: 1, season: 'winter', dayOfSeason: D });
    expect(calendarOf(4 * D)).toEqual({ year: 2, season: 'spring', dayOfSeason: 1 });
  });

  it('formats a date like "Year 1, Spring, day 1"', () => {
    expect(formatDate(0)).toBe('Year 1, Spring, day 1');
  });
});
