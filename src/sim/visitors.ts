/**
 * What festival visitors say of the village (design doc "Showing it off"): people from the villages it has found judge it
 * as a whole by its beauty score, praise one thing and wish for another. Words in `visitors.json`, thresholds in
 * `balance.json` `visitors`. It is only talk: nothing is gained or lost by it.
 */
import { isSaxonHouse } from './houseUpgrades';
import balance from './balance.json';
import { beautyScore, newcomerBeauty, tidyHouseCount } from './beauty';
import { calendarOf } from './calendar';
import { decorationsOf } from './decor';
import { BUILDING_SPECS, DEFAULT_HOUSE } from './map';
import { foundNeighbours } from './neighbourSites';
import { styleOf } from './regionalStyles';
import { createRng } from './rng';
import type { GameState } from './state';
import words from './visitors.json';
import { wornHouses } from './upkeep';

const V = balance.visitors;

export type VisitorTopic = keyof typeof words.wish | keyof typeof words.praise;

export interface VisitorRemark {
  /** The neighbouring village the visitor came from. */
  from: string;
  text: string;
  about: 'verdict' | 'praise' | 'wish';
}

/** What there is to praise, and what is wanting, the most pressing first. */
export function visitorTopics(state: GameState): { praised: (keyof typeof words.praise)[]; wanting: (keyof typeof words.wish)[] } {
  const praised: (keyof typeof words.praise)[] = [];
  const wanting: (keyof typeof words.wish)[] = [];
  const houses = state.buildings.filter((b) => b.kind === 'house' && b.done);
  if (!houses.length) return { praised, wanting };
  const weigh = (topic: keyof typeof words.praise & keyof typeof words.wish, good: boolean, poor: boolean) => {
    if (good) praised.push(topic);
    else if (poor) wanting.push(topic);
  };
  if (wornHouses(state).length) wanting.push('repairs');
  // What the player set up, not what the village was founded with.
  const made = state.buildings.filter((b) => b.done && BUILDING_SPECS[b.kind].decoration && !BUILDING_SPECS[b.kind].founding);
  weigh('decorations', made.length >= Math.max(V.decorationsMin, houses.length * V.decorationsPerHouse), made.length === 0);
  const family = houses.map((h) => decorationsOf(state, h));
  const flowered = family.filter((d) => d.includes('windowFlowers')).length + made.filter((b) => b.kind === 'flowerBed').length;
  // Window boxes and beds lie under snow all winter: there are no flowers to praise or to miss.
  if (calendarOf(state.day).season !== 'winter') weigh('flowers', flowered >= houses.length * V.flowersPerHouse, flowered === 0);
  const tidy = tidyHouseCount(state) / houses.length;
  weigh('paths', tidy >= V.pathsGood, tidy < V.pathsPoor);
  // How many different things there are to see: the decorations set up, and the houses that do not look alike.
  const looks = new Set(
    houses.map((h, i) => {
      // As drawn: in the style of whoever lives there (or last did), and with the plain fittings if none were written down.
      const living = state.families.find((f) => f.id === h.familyId);
      const saxon = isSaxonHouse(state, h);
      const [culture, style] = saxon ? ['saxon'] : living ? [living.culture, styleOf(state, living)] : [h.prideCulture, h.prideStyle];
      const { size, roof: built, porch, shutters, wash, gate } = h.house ?? DEFAULT_HOUSE;
      const roof = saxon ? 'shingle' : built;
      return JSON.stringify([culture, style, size, roof, porch, shutters, wash, gate, [...family[i]].sort()]);
    }),
  );
  const kinds = looks.size + new Set(made.map((b) => b.kind)).size;
  weigh('variety', kinds >= V.varietyGood, kinds <= V.varietyPoor);
  const parts = beautyScore(state).parts;
  const trees = parts.find((p) => p.id === 'trees')!.points / balance.beauty.treePoints / houses.length;
  weigh('trees', trees >= V.treesGood, trees < V.treesPoor);
  if (parts.some((p) => (p.id === 'churches' || p.id === 'tower') && p.points > 0)) praised.push('churches');
  return { praised, wanting };
}

/**
 * What the visitors to today's festival say: a verdict, then a praise and a wish where there are any. Nobody comes from a
 * village that has not been found. Drawn from its own stream, so it shifts none of the village's draws.
 */
export function visitorRemarks(state: GameState, festival: string): VisitorRemark[] {
  const found = foundNeighbours(state);
  if (!found.length) return [];
  const { total } = beautyScore(state);
  const bar = newcomerBeauty(state);
  const { praised, wanting } = visitorTopics(state);
  // Its own stream, told apart by the day, the feast and where the neighbours lie (which no play ever moves).
  const where = state.neighbours.reduce((h, n) => Math.imul(h ^ Math.floor(n.x * 1009 + n.y * 9176), 0x01000193), state.day * 7919);
  const rng = createRng([...festival].reduce((h, c) => Math.imul(h ^ c.charCodeAt(0), 0x01000193), where));
  const draw = <T,>(list: T[]) => list[Math.floor(rng() * list.length)];
  const remark = (about: VisitorRemark['about'], lines: string[]): VisitorRemark => ({ from: state.neighbours[draw(found)].name, text: draw(lines), about });
  const remarks = [remark('verdict', words.verdict[total >= bar ? 'lovely' : total >= bar * V.pleasantShare ? 'pleasant' : 'plain'])];
  // Which praise is drawn varies from feast to feast; worn walls are always spoken of first.
  if (praised.length) remarks.push(remark('praise', words.praise[draw(praised)]));
  if (wanting.length) remarks.push(remark('wish', words.wish[wanting[0] === 'repairs' ? 'repairs' : draw(wanting)]));
  return remarks;
}
