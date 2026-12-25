import { competes } from './competition';
import { judgePrize } from './prize';
import { harvestNews } from './fortune';
import balance from './balance.json';
import { calendarOf, capitalise, SEASONS } from './calendar';
import { startRecovery } from './cultures';
import { fullName, familyName } from './names';
import { nextRandom } from './rng';
import { activeFamilies, addLog, emptyFono, familyOf, type Family, type GameState, type WorkJob, tradeJobs } from './state';
import { refillBushes } from './nodes';
import { forestNote } from './forestOutlook';
import { fonoSummary } from './fonoStories';
import { askToSettle, holdDueFestivals } from './festival';
import { births, courtship, deaths, weddings } from './life';
import { joinFamilyTrade } from './jobs';
import { tierSummary } from './progression';
import { dailyHeatingNeed, winterFoodNeed, winterWoodNeed } from './winter';

const TRADE_STORIES: Record<string, string> = {
  farmer: 'worked the fields from dawn to dusk',
  fisher: 'brought home baskets of fish from the pond',
  woodcutter: 'stacked fresh wood behind every house',
  builder: 'kept the village’s roofs and walls in good repair',
  reedCutter: 'cut reed for new roofs',
  clayDigger: 'dug clay for new walls',
  milker: 'milked the cows morning and evening',
  cheesemaker: 'pressed and turned the cheeses',
  carver: 'carved spoons, chests and gateposts',
  fruitGrower: 'picked apples and plums',
  distiller: 'watched over the still',
  pondKeeper: 'fed the carp and netted the pond',
  saltBoiler: 'boiled brine down to salt',
  vintner: 'tended the vines and pressed the grapes',
  spinner: 'spun cloth and sang songs by the fire',
  shepherd: 'minded the flock and sheared the wool',
  woolSpinner: 'spun the wool into cloth by the fire',
  embroiderer: 'stitched flowers and birds into the cloth',
  musician: 'played music that carried down the street',
  miller: 'ground the village’s grain into flour',
  baker: 'baked the village’s bread',
  smith: 'kept the forge ringing and the tools sharp',
};

function comeOfAge(state: GameState): void {
  const C = balance.comingOfAge;
  for (const v of state.villagers) {
    if (v.age !== balance.comingOfAgeYears) continue;
    const f = familyOf(state, v);
    if (nextRandom(state) < C.wishChance) {
      const options = (C.wishJobs as WorkJob[]).filter((j) => !tradeJobs(f).includes(j));
      const wish = options[Math.floor(nextRandom(state) * options.length)];
      state.decisions.push({ id: state.nextId++, type: 'comingOfAge', villagerId: v.id, wish });
      addLog(state, 'people', `${fullName(state, v)} has come of age and wants to become a ${wish.replace(/([A-Z])/g, ' $1').toLowerCase()}.`);
    } else {
      joinFamilyTrade(state, v);
      addLog(state, 'people', `${fullName(state, v)} has come of age and takes up the ${f.surname} family trade.`);
    }
  }
}

function familyStory(state: GameState): string {
  const fams = state.families;
  const seasonIndex = Math.floor(state.day / balance.daysPerSeason);
  // Every departure since the last summary is told once, together.
  const leavers = fams.filter(
    (f) => f.leftOnDay !== undefined && !f.departureTold && state.day - f.leftOnDay <= balance.daysPerSeason,
  );
  for (const f of fams) if (f.leftOnDay !== undefined) f.departureTold = true;
  if (leavers.length) {
    const told = leavers.map((f) => {
      const name = capitalise(familyName(f));
      if (f.lineEnded) return `${name} line has ended.`;
      return f.leftHouse ? `${name}’s house stands empty now.` : `${name} moved on.`;
    });
    return `${told.join(' ')} The neighbours still talk about them.`;
  }
  const active = activeFamilies(state);
  if (active.length === 0) return 'The street is quiet.';
  const f: Family = active[seasonIndex % active.length];
  if (f.cold || f.hungry) return `${capitalise(familyName(f))} had a hard time of it and hope for better days.`;
  const working = state.villagers.some((v) => v.familyId === f.id && (tradeJobs(f) as string[]).includes(v.job));
  if (working) return `${capitalise(familyName(f))} ${TRADE_STORIES[f.trade[0]]}.`;
  return `${capitalise(familyName(f))} wished they could work in their own trade.`;
}

function whatsNext(state: GameState): string {
  const { season } = calendarOf(state.day);
  switch (season) {
    case 'spring':
      return 'Spring: a new year. Fields give little until summer.';
    case 'summer':
      return 'Summer: fields give their most. The harvest festival comes at the end of summer.';
    case 'autumn': {
      const wood = winterWoodNeed(state);
      const food = winterFoodNeed(state);
      return `Autumn: the last chance to stock up. Winter will need about ${Math.round(wood)} wood and ${Math.round(food)} food.`;
    }
    case 'winter':
      return `Winter: no farming, reed cutting or clay digging. Fires burn ${+dailyHeatingNeed(state).toFixed(1)} wood a day.`;
  }
}

/** Runs once when a new season begins. */
export function startSeason(state: GameState): void {
  const { year, season } = calendarOf(state.day);
  // A villager's whole youth passes in a few seasons, so lives move every season, not once a year.
  if (season === SEASONS[0]) startRecovery(state);
  deaths(state);
  comeOfAge(state);
  weddings(state);
  // Winter courting is the fonó's (`winterEvening`); the rest of the year couples meet at work and in the street, less often than by its warm fire.
  if (season !== SEASONS[3]) courtship(state, () => nextRandom(state), balance.life.courtshipOutdoors, undefined, (w, m) => `${fullName(state, w)} and ${fullName(state, m)} are courting.`);
  if (season === SEASONS[1]) refillBushes(state);
  if (season === SEASONS[3]) state.fono = { ...emptyFono(), warm: state.fono.warm };
  births(state);
  holdDueFestivals(state);
  // Judged in autumn, when the year's gardens have had their summer.
  const prize = season === SEASONS[2] && year >= balance.prize.firstYear && competes(state) ? judgePrize(state) : undefined;
  if (season !== SEASONS[3]) askToSettle(state);
  const forest = forestNote(state);
  // Told in spring, once the winter's evenings are over (the record is cleared when the next winter starts).
  const fono = season === SEASONS[0] ? fonoSummary(state) : undefined;
  const tier = tierSummary(state);
  const harvests = season === SEASONS[2] ? harvestNews(state) : undefined;
  state.progression.toldTier = state.progression.tier;
  state.summary = {
    year,
    season,
    food: state.resources.food,
    wood: state.resources.wood,
    stone: state.resources.stone,
    people: state.villagers.length,
    peopleChange: state.villagers.length - state.seasonStartPeople,
    next: whatsNext(state),
    story: familyStory(state),
    ...(forest ? { forest } : {}),
    ...(fono ? { fono } : {}),
    ...(tier ? { tier } : {}),
    ...(prize ? { prize } : {}),
    ...(harvests ? { neighbours: harvests } : {}),
  };
  state.seasonStartPeople = state.villagers.length;
}
