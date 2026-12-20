import type { NodeKind } from '../sim/nodes';
import type { Culture, Job, Resource } from '../sim/state';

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

export const JOB_ICONS: Record<Job, string> = {
  farmer: '🌾',
  fisher: '🐟',
  woodcutter: '🪓',
  miner: '⛏',
  gatherer: '🧺',
  reedCutter: '🌿',
  clayDigger: '🧱',
  builder: '🔨',
  spinner: '🧵',
  shepherd: '🐑',
  woolSpinner: '🧶',
  embroiderer: '🪡',
  milker: '🥛',
  cheesemaker: '🧀',
  musician: '🎻',
  smith: '⚒',
  miller: '🌬',
  baker: '🥖',
  idle: '💤',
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

export const CULTURE_COLORS: Record<Culture, string> = {
  hungarian: '#c0392b',
  romanian: '#2e5aac',
  roma: '#e0a526',
  saxon: '#2c8c6c',
};

export function fmt(n: number): string {
  return Math.round(n).toLocaleString('en');
}

export function fmtDelta(n: number): string {
  const r = Math.round(n * 10) / 10;
  return `${r >= 0 ? '+' : '−'}${Math.abs(r)}/day`;
}

export const BUILDING_LABELS: Record<string, string> = {
  house: 'House',
  field: 'Field',
  woodcutterHut: 'Woodcutter’s hut',
  reedBed: 'Reed bed',
  clayPit: 'Clay pit',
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
  flowerBed: 'Flower bed',
  fence: 'Fence',
  noticeBoard: 'Notice board',
  maypole: 'Maypole',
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
