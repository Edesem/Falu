import { calendarOf } from '../sim/calendar';
import { clockHour } from '../view/daylight';

/** The part of the day an hour (0..24, or past 24 for the small hours of the next day) falls in. */
export function dayPeriod(hour: number): 'Morning' | 'Afternoon' | 'Evening' | 'Night' {
  const h = ((hour % 24) + 24) % 24;
  if (h >= 5 && h < 12) return 'Morning';
  if (h >= 12 && h < 18) return 'Afternoon';
  if (h >= 18 && h < 21.5) return 'Evening';
  return 'Night';
}

/** An hour as people say it: "9:00 am", "3:30 pm". */
export function clockText(hour: number): string {
  const total = Math.floor((((hour % 24) + 24) % 24) * 60 + 1e-6); // the epsilon keeps 35 minutes from reading as 34.999…
  const h = Math.floor(total / 60);
  const m = total % 60;
  return `${h % 12 || 12}:${String(m).padStart(2, '0')} ${h < 12 ? 'am' : 'pm'}`;
}

/** The game clock's hour on a day, at a fraction (0..1) of it: the same clock that drives the sky. */
export function hourOf(day: number, dayFraction: number): number {
  return clockHour(dayFraction, calendarOf(day).season);
}
