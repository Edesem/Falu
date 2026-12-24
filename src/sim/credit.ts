import { BUILDING_LABELS } from './buildingLabels';
import { calendarOf } from './calendar';
import { BUILDING_SPECS, type Building } from './map';
import { familyName } from './names';
import { addLog, type GameState, type Villager } from './state';

/** Builders' credit: which family built what, and when. */

/** Notes `points` of work on a site, shared evenly between whoever is on it. */
export function creditWork(site: Building, hands: readonly Villager[], points: number): void {
  if (hands.length === 0 || points <= 0) return;
  const crew = (site.crew ??= {});
  for (const v of hands) crew[v.familyId] = (crew[v.familyId] ?? 0) + points / hands.length;
}

/** Signs a finished building for the family that did most of the work (the longest in the village, if level), and tells the chronicle. */
export function signOff(state: GameState, b: Building): void {
  const [most] = Object.entries(b.crew ?? {}).sort(([a, x], [c, y]) => y - x || Number(a) - Number(c));
  delete b.crew;
  b.built = { day: state.day };
  const family = most && state.families.find((f) => f.id === Number(most[0]));
  if (!family) return;
  b.built.familyId = family.id;
  // A row of fence pieces is no chapter of the village's story.
  if (!BUILDING_SPECS[b.kind].decoration) addLog(state, 'house', `${BUILDING_LABELS[b.kind]} built by ${familyName(family)}.`, { chronicle: true });
}

/** "Built by the Ács family, Year 3", or null for a building with no record. */
export function creditLine(state: Pick<GameState, 'families'>, b: Building): string | null {
  if (!b.built) return null;
  const family = state.families.find((f) => f.id === b.built!.familyId);
  const year = `Year ${calendarOf(b.built.day).year}`;
  return family ? `Built by ${familyName(family)}, ${year}` : `Built in ${year}`;
}
