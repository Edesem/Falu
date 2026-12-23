import { afterEach, beforeEach } from 'vitest';
import { FESTIVALS, setFestivalCalendar } from '../festival';

/**
 * For tests about something other than the spring festivals, which would stop the clock and cover the screen: leaves only
 * the harvest in the calendar for each test of the file, and puts the whole calendar back after it.
 */
export function harvestOnly(): void {
  beforeEach(() => setFestivalCalendar(FESTIVALS.filter((f) => f.id === 'harvest')));
  afterEach(() => setFestivalCalendar(FESTIVALS));
}
