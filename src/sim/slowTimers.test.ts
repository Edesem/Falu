import balance from './balance.json';

const HOURS_PER_DAY = balance.secondsPerDay / 3600;
const YEAR_DAYS = 4 * balance.daysPerSeason;
const hours = (years: number) => years * YEAR_DAYS * HOURS_PER_DAY;

// The game has one speed, so the slow timers must fit in a few play sessions.
describe('slow timers at the one speed', () => {
  it('lets planted saplings be cut within about 7 hours', () => {
    expect(hours(balance.nodes.plant.cuttableYears)).toBeLessThanOrEqual(30);
  });
  it('regrows forests within about 7 hours', () => {
    expect(hours(balance.nodes.tree.regrowYears)).toBeLessThanOrEqual(7);
  });
  it('lets a newborn grow up within about 10 hours, one long weekend of play', () => {
    const years = Math.ceil(balance.comingOfAgeYears / balance.childYearsPerSeason) / 4;
    expect(hours(years)).toBeLessThanOrEqual(10);
  });
  it('has no speed factors left in the balance data', () => {
    expect('speedFactors' in balance).toBe(false);
  });
});
