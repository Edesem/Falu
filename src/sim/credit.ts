import { BUILDING_LABELS } from './buildingLabels';
import { calendarOf } from './calendar';
import { workerOutputMultiplier } from './jobs';
import { BUILDING_SPECS, type Building } from './map';
import { familyName } from './names';
import { addLog, type GameState, type Villager } from './state';

/** Builders' credit: which family built what, and when. */

/** Notes `points` of work on a site, shared between whoever is on it by how much each gets done. */
export function creditWork(state: GameState, site: Building, hands: readonly Villager[], points: number): void {
  // One pair of hands does it all, whatever job they hold (someone sent by order may have none).
  const output = hands.length === 1 ? [1] : hands.map((v) => workerOutputMultiplier(state, v));
  const all = output.reduce((sum, n) => sum + n, 0);
  if (all <= 0 || points <= 0) return;
  const crew = (site.crew ??= {});
  hands.forEach((v, i) => (crew[v.familyId] = (crew[v.familyId] ?? 0) + (points * output[i]) / all));
}

/** How much of a site's work must be on record for a family to be named: a site half built before the credit was kept names none. */
const ON_RECORD = 0.5;

/** Signs a finished building for the family that did most of the work (the longest in the village, if level), and tells the chronicle. */
export function signOff(state: GameState, b: Building): void {
  const [most] = Object.entries(b.crew ?? {}).sort(([a, x], [c, y]) => y - x || Number(a) - Number(c));
  const onRecord = Object.values(b.crew ?? {}).reduce((sum, n) => sum + n, 0) >= b.required * ON_RECORD - 1e-6;
  delete b.crew;
  b.built = { day: state.day };
  const family = onRecord && most && state.families.find((f) => f.id === Number(most[0]));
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
