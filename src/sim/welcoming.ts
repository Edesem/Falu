/**
 * Who is drawn to the village (design doc, Culture and identity: "You influence the mix by what you build and
 * welcome"): the churches that stand, the festivals held and the neighbours helped raise the chance that a family
 * asking to settle is of that people. Nobody's chance ever falls to nothing, and nobody is made to change or leave.
 * The numbers are `cultures.welcome` in balance.json.
 */
import balance from './balance.json';
import { YEAR_DAYS } from './calendar';
import { famousTrades } from './fame';
import families from './families.json';
import { calendar } from './festivalCalendar';
import type { BuildingKind } from './map';
import { textHash } from './regionalStyles';
import { addLog, type Culture, type GameState, type WorkJob } from './state';
import { surnameOptions, takenSurnames } from './surnames';
import { productDefs } from './workshops';

const W = balance.cultures.welcome;
const CHURCHES = balance.cultures.identityChurches as Record<Culture, BuildingKind[]>;
const CULTURES = Object.keys(families.cultureWeights) as Culture[];

const lastYear = (state: GameState, day: number) => day > state.day - YEAR_DAYS;

/** How much each thing done adds to a people's chance, 0 when it was not done. */
function pullsOf(state: GameState, culture: Culture) {
  // The Roma keep the faith of their neighbours, so no church is theirs alone.
  const church = culture !== 'roma' && state.buildings.some((b) => b.done && CHURCHES[culture].includes(b.kind)) ? W.church : 0;
  // A people has one feast of its own a year, so it counts once however often it is held.
  const feast = (state.festival.history ?? []).some((h) => {
    const of = calendar.find((f) => f.id === h.id)?.cultures;
    return h.held && lastYear(state, h.day) && of?.includes(culture) && of.length < CULTURES.length;
  });
  const helps = (state.helped ?? []).filter((h) => h.culture === culture && lastYear(state, h.day)).length;
  return { church, festival: feast ? W.festival : 0, help: Math.min(W.helpMax, helps * W.help) };
}

/** The chance of each people among families asking to settle, as weights. */
export function newcomerWeights(state: GameState): Record<Culture, number> {
  return Object.fromEntries(
    CULTURES.map((c) => {
      const p = pullsOf(state, c);
      return [c, families.cultureWeights[c] * (1 + p.church + p.festival + p.help)];
    }),
  ) as Record<Culture, number>;
}

/** The peoples whose chance the village has raised, and why, for the player. */
export function welcomePulls(state: GameState): { culture: Culture; reasons: string[] }[] {
  // As `generateCandidate` draws: only from the peoples with a name left, unprompted or for a famous craft.
  const taken = takenSurnames(state);
  const famous = famousTrades(state, balance.fame.newcomerFromLevel).map((id) => productDefs()[id].trade as WorkJob);
  const open = CULTURES.filter((c) => [undefined, ...famous].some((trade) => surnameOptions(c, taken, trade).length > 0));
  const weights = newcomerWeights(state);
  const total = open.reduce((sum, c) => sum + weights[c], 0);
  const baseTotal = open.reduce((sum, c) => sum + families.cultureWeights[c], 0);
  // Chances are shares: a small pull can be outweighed by others', and then the people is not likelier to come.
  return open.filter((c) => weights[c] / total > families.cultureWeights[c] / baseTotal + 1e-9).map((culture) => {
    const p = pullsOf(state, culture);
    const reasons = [p.church > 0 && 'their church', p.festival > 0 && 'their festivals', p.help > 0 && 'help we gave'].filter((r): r is string => !!r);
    return { culture, reasons };
  }).filter((x) => x.reasons.length > 0);
}

/** Remembers that the village lent a hand: to one of the neighbours it knows, if it knows any. */
export function helpNeighbour(state: GameState, occasion: string): void {
  const known = state.neighbours.filter((n) => n.foundOn !== undefined);
  if (!known.length) return;
  const n = known[((textHash(`${state.day}:${occasion}`) ^ (state.map.seed ?? 0)) >>> 0) % known.length];
  state.helped = [...(state.helped ?? []).filter((h) => lastYear(state, h.day)), { day: state.day, culture: n.culture, name: n.name }];
  addLog(state, 'event', `${n.name} will remember our help.`, { topic: occasion });
}
