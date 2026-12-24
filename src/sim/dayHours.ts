import balance from './balance.json';
import { calendarOf, type Season } from './calendar';

/** When the parts of a game day come, as fractions of it (see `view/daylight.ts` for the clock). */
export interface DayHours {
  /** Work stops, the walk home begins and orders are refused. */
  leaveWork: number;
  /** The sun sets on the game clock. */
  sunset: number;
  /** The evening's company (fonó, carol singers, festival) starts, at least a 0.06 day walk after work. */
  gatherAt: number;
  /** The company breaks up and goes home; ask `partsAt` (`positions.ts`), as a festival night runs on. */
  partAt: number;
  /** When the company of a festival night breaks up. */
  festivalPartAt: number;
  /** How many times faster than the day the clock runs from `leaveWork` until the last one is in. */
  eveningPace: number;
}

const USUAL: DayHours = {
  leaveWork: balance.orders.workDay.leaveWork,
  sunset: balance.nightStartsAt,
  ...balance.dayHours.usual,
};

const BY_SEASON: Record<Season, DayHours> = { spring: USUAL, summer: USUAL, autumn: USUAL, winter: balance.dayHours.winter };

export const hoursOf = (season: Season): DayHours => BY_SEASON[season];

export const hoursOn = (day: number): DayHours => hoursOf(calendarOf(day).season);

/** The fraction of `day` at which work stops. */
export const leaveWorkOn = (day: number): number => hoursOn(day).leaveWork;
