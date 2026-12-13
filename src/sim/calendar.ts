import balance from './balance.json';

export const SEASONS = ['spring', 'summer', 'autumn', 'winter'] as const;
export type Season = (typeof SEASONS)[number];

export interface CalendarDate {
  year: number;
  season: Season;
  dayOfSeason: number;
}

const DAYS = balance.daysPerSeason;

/** Days in a full year: one `daysPerSeason` per season. */
export const YEAR_DAYS = SEASONS.length * DAYS;

export function calendarOf(day: number): CalendarDate {
  const seasonIndex = Math.floor(day / DAYS);
  return {
    year: Math.floor(seasonIndex / SEASONS.length) + 1,
    season: SEASONS[seasonIndex % SEASONS.length],
    dayOfSeason: (day % DAYS) + 1,
  };
}

export function capitalise(s: string): string {
  return s.charAt(0).toUpperCase() + s.slice(1);
}

export function formatDate(day: number): string {
  const { year, season, dayOfSeason } = calendarOf(day);
  return `Year ${year}, ${capitalise(season)}, day ${dayOfSeason}`;
}
