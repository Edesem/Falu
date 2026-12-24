import type { FestivalChoice } from '../sim/festival';
import type { NodeKind } from '../sim/nodes';
import type { Culture, Job, Resource, Neighbour } from '../sim/state';

/** The parts of a festival score, as the player reads them. */
export const SCORE_PART_LABELS: Record<FestivalChoice['part'], string> = { feast: 'feast', music: 'music', houses: 'houses', decor: 'decorations', warmth: 'warmth' };

export const JOB_LABELS: Record<Job, string> = {
  farmer: 'Farmer',
  fisher: 'Fisher',
  woodcutter: 'Woodcutter',
  miner: 'Miner',
  gatherer: 'Gatherer',
  reedCutter: 'Reed cutter',
  clayDigger: 'Clay digger',
  builder: 'Builder',
  spinner: 'Spinner',
  shepherd: 'Shepherd',
  woolSpinner: 'Wool spinner',
  embroiderer: 'Embroiderer',
  milker: 'Milker',
  cheesemaker: 'Cheesemaker',
  musician: 'Musician',
  smith: 'Smith',
  miller: 'Miller',
  baker: 'Baker',
  idle: 'Idle',
};

export const JOB_COLORS: Record<Job, string> = {
  farmer: '#4caf50',
  fisher: '#2f7bd8',
  woodcutter: '#7a4b22',
  miner: '#8a8f99',
  gatherer: '#b3213b',
  reedCutter: '#c9b458',
  clayDigger: '#c87f3a',
  builder: '#888888',
  spinner: '#d27bb0',
  shepherd: '#e8e2d0',
  woolSpinner: '#c9a0dc',
  embroiderer: '#c0392b',
  milker: '#e8e2cf',
  cheesemaker: '#e0b43c',
  musician: '#9c4dcc',
  smith: '#333333',
  miller: '#c8b88a',
  baker: '#d98a3d',
  idle: '#dddddd',
};

export const RESOURCE_LABELS: Record<Resource, string> = {
  food: 'Food',
  wood: 'Wood',
  reed: 'Reed',
  clay: 'Clay',
  stone: 'Stone',
  coins: 'Coins',
  cloth: 'Cloth',
};

export const CULTURE_LABELS: Record<Culture, string> = {
  hungarian: 'Hungarian',
  romanian: 'Romanian',
  roma: 'Roma',
  saxon: 'Saxon',
};

export function fmt(n: number): string {
  return Math.round(n).toLocaleString('en');
}

function roundDelta(n: number): number {
  return Math.round(n * 10) / 10;
}

/** A per-day change as text: `+2.5/day`, `−3/day`, or a plain `0/day` when nothing changes. */
/** How long a stock lasts at its current loss, in plain words; nothing when it is not shrinking or is already empty. */
export function runwayText(stock: number, delta: number): string | null {
  if (delta >= 0 || stock <= 0) return null;
  const days = Math.max(1, Math.floor(stock / -delta));
  return `${days} ${days === 1 ? 'day' : 'days'} left`;
}

export function fmtDelta(n: number): string {
  const r = roundDelta(n);
  if (r === 0) return '0/day';
  return `${r > 0 ? '+' : '−'}${Math.abs(r)}/day`;
}

/** The CSS class for a per-day change: grey when nothing changes, green for a gain, red for a loss. */
export function deltaClass(n: number): 'zero' | 'pos' | 'neg' {
  const r = roundDelta(n);
  return r === 0 ? 'zero' : r > 0 ? 'pos' : 'neg';
}

export const BUILDING_LABELS: Record<string, string> = {
  house: 'House',
  field: 'Field',
  woodcutterHut: 'Woodcutter’s hut',
  reedBed: 'Reed bed',
  clayPit: 'Clay pit',
  villageHall: 'Village barn',
  storehouse: 'Storehouse',
  green: 'Village green',
  quarry: 'Stone quarry',
  gatherersHut: 'Gatherer’s hut',
  spinningHouse: 'Spinning house (fonó)',
  sheepfold: 'Sheepfold',
  embroideryWorkshop: 'Embroidery workshop',
  cowshed: 'Cowshed',
  dairy: 'Dairy',
  well: 'Well',
  mill: 'Mill',
  bakery: 'Bakery',
  waysideCross: 'Wayside cross',
  bench: 'Bench',
  villageSign: 'Village sign',
  flowerBed: 'Flower bed',
  fence: 'Fence',
  noticeBoard: 'Notice board',
  maypole: 'Maypole',
  catholicChurch: 'Roman Catholic church',
  reformedChurch: 'Reformed church',
  unitarianChurch: 'Unitarian church',
  lutheranChurch: 'Lutheran church',
  orthodoxChurch: 'Orthodox church',
  greekCatholicChurch: 'Greek Catholic church',
};

export function fmtCost(cost: Partial<Record<Resource, number>>): string {
  return (Object.entries(cost) as [Resource, number][])
    .filter(([, n]) => n > 0)
    .map(([r, n]) => `${Math.round(n)} ${r}`)
    .join(', ');
}

export const NODE_LABELS: Record<NodeKind, string> = { tree: 'Tree', stone: 'Stone', bush: 'Berry bush', outcrop: 'Rock outcrop', sheep: 'Sheep' };

/** What a node's amount is counted in. */
export const NODE_YIELD_LABELS: Record<NodeKind, string> = { tree: 'wood', stone: 'stone', bush: 'food', outcrop: 'stone', sheep: 'food' };

/** How big a neighbouring village is; a large Saxon one is a market town. */
export function neighbourSizeLabel({ culture, size }: Neighbour): string {
  if (size === 'large') return culture === 'saxon' ? 'market town' : 'large village';
  return size === 'small' ? 'small village' : 'village';
}
