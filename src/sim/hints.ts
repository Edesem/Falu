import { BUILDING_SPECS } from './map';
import balance from './balance.json';
import { YEAR_DAYS } from './calendar';
import { activeFamilies, type GameState } from './state';
import { winterWoodNeed } from './winter';

const MAX_HINTS = 4;

/** A few one-line tips for the first year. */
export function hints(state: GameState): string[] {
  const days = balance.daysPerSeason;
  const winterStarts = days * 3;
  if (state.day >= YEAR_DAYS) return [];
  const out: string[] = [];
  const has = (kind: string) => state.buildings.some((b) => b.kind === kind);
  const houses = state.buildings.filter((b) => b.kind === 'house').length;
  const jobBoard = activeFamilies(state).length > 1 || state.buildings.some((b) => b.done && b.kind !== 'house' && !BUILDING_SPECS[b.kind].decoration && !BUILDING_SPECS[b.kind].founding);
  if (state.day < 15) {
    out.push(
      jobBoard
        ? 'Use + and − on the job board to move villagers between jobs.'
        : 'Click a villager, then a tree, stone or berry bush, to give your first orders.',
    );
  }
  if (houses < 2) out.push('Gather wood and stone, and build a second house on an empty plot so another family can settle.');
  if (state.day < winterStarts) {
    const wood = winterWoodNeed(state);
    out.push(`Winter is coming in ${winterStarts - state.day} days. You’ll need about ${wood} wood to stay warm.`);
  }
  if (!has('spinningHouse') && activeFamilies(state).some((f) => f.trade.includes('spinner'))) {
    out.push('Build a spinning house (fonó) next to the street: your spinners can only spin cloth there, and it needs wood to stay warm in winter.');
  }
  if (!state.buildings.some((b) => b.done && b.kind === 'reedBed') && activeFamilies(state).some((f) => f.trade.includes('reedCutter'))) {
    out.push('Your reed cutters have no work yet: build a reed bed by the pond for them.');
  }
  if (houses > 1 && (!has('reedBed') || !has('clayPit'))) out.push('New houses need reed, clay and stone: build a reed bed by the pond and a clay pit on the clay, and buy stone at market until you can gather it.');
  if (activeFamilies(state).length > 1 && !has('green') && state.day < days * 2) out.push('Build a village green and set feast food aside for the harvest festival at the end of summer.');
  return out.slice(0, MAX_HINTS);
}
