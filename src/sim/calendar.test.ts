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

  it('moves to summer after 30 days', () => {
    expect(calendarOf(30)).toEqual({ year: 1, season: 'summer', dayOfSeason: 1 });
  });

  it('reaches winter on day 91 and year 2 after 120 days', () => {
    expect(calendarOf(90).season).toBe('winter');
    expect(calendarOf(119)).toEqual({ year: 1, season: 'winter', dayOfSeason: 30 });
    expect(calendarOf(120)).toEqual({ year: 2, season: 'spring', dayOfSeason: 1 });
  });

  it('formats a date like "Year 1, Spring, day 1"', () => {
    expect(formatDate(0)).toBe('Year 1, Spring, day 1');
  });
});
