import { HOUSE_UPGRADES } from '../sim/houseUpgrades';
import { DEFAULT_HOUSE, type HouseOptions } from '../sim/map';
import { BRANCHES, NODES, TIERS, deedProgress, nodeById, type ProgressionNode } from '../sim/progression';
import type { GameState, Job } from '../sim/state';
import type { IconName } from './icons';
import { BUILDING_LABELS, JOB_LABELS } from './labels';

/** The picture of every skill in the tree. */
export const NODE_ICONS: Record<string, IconName> = {
  gatherersHut: 'gatherer', reedBed: 'reedCutter', kitchenGarden: 'carrot', dryingRack: 'rack', cowshed: 'milker', dairy: 'cheesemaker', vineyard: 'vintner', goosePen: 'goose', pressHouse: 'barrel', saltWorks: 'saltBoiler', carving: 'carver', orchard: 'fruitGrower', still: 'distiller',
  fishPond: 'pondKeeper', sheepfold: 'shepherd', mill: 'mill', bakery: 'baker',
  woodcutterHut: 'woodcutter', quarry: 'miner', clayPit: 'clayDigger', sawpit: 'saw', treeNursery: 'plant',
  spinningHouse: 'spinner', embroidery: 'embroiderer', marketStall: 'stall',
  green: 'land', well: 'well', seasonalFestivals: 'festival', churches: 'church',
  streets: 'path', storehouse: 'stockpile', whitewash: 'brush', largerHouses: 'bigHouse', porches: 'porch', carvedGate: 'gate', roofTypes: 'roof',
  waysideCross: 'wayCross', bench: 'bench', flowerBed: 'flowers', fence: 'fence', noticeBoard: 'board', maypole: 'maypole',
};

/** A house with the upgrade a skill opens, for its picture (the gate stands in the street, outside a house's picture). */
export const HOUSE_LOOKS: Record<string, HouseOptions> = {
  whitewash: { ...DEFAULT_HOUSE, wash: 'sky' },
  largerHouses: { ...DEFAULT_HOUSE, size: 'large' },
  porches: { ...DEFAULT_HOUSE, porch: true },
  roofTypes: { ...DEFAULT_HOUSE, roof: 'shingle' },
};

/**
 * Where a skill stands: learned; ready (can be learned now); poor (only Renown is missing); todo (its deed is not done);
 * after (another skill comes first); later (a placeholder the game cannot give yet).
 */
export type StatusKind = 'learned' | 'ready' | 'poor' | 'todo' | 'after' | 'later';
export interface NodeStatus {
  kind: StatusKind;
  icon: IconName;
  /** A few words, short enough for a tile. */
  word: string;
}

export function nodeStatus(state: GameState, node: ProgressionNode): NodeStatus {
  const taken = state.progression.taken;
  if (taken.includes(node.id)) return { kind: 'learned', icon: 'check', word: 'Learned' };
  if (node.later) return { kind: 'later', icon: 'later', word: 'Not possible yet' };
  const first = node.prerequisites.filter((p) => !taken.includes(p));
  if (first.length) return { kind: 'after', icon: 'after', word: first.length === 1 ? `After ${nodeById(first[0]).name.replace(/ \(.*\)$/, '')}` : `After ${first.length} others` };
  const open = deedProgress(state, node.id).find((p) => p.have < p.need);
  if (open) return { kind: 'todo', icon: 'build', word: `To do: ${open.have}/${open.need}` };
  const cost = node.renownCost;
  if (state.renown < cost) return { kind: 'poor', icon: 'starEmpty', word: `Renown: ${state.renown}/${cost}` };
  return { kind: 'ready', icon: 'star', word: `Learn: ${cost || 'free'}` };
}

/** The skills of one branch the village can see: each right after the one it needs, and what is not possible yet at the end. */
export function branchNodes(state: GameState, branch: string): ProgressionNode[] {
  const seen = NODES.filter((n) => n.branch === branch && n.tier <= state.progression.tier).sort((a, b) => Number(!!a.later) - Number(!!b.later) || a.tier - b.tier);
  const out: ProgressionNode[] = [];
  const add = (n: ProgressionNode) => {
    if (out.includes(n)) return;
    out.push(n);
    if (!n.later) seen.filter((m) => !m.later && m.prerequisites.includes(n.id)).forEach(add);
  };
  // Those that need another of the branch come with it; the rest lead.
  const leads = (n: ProgressionNode) => n.later || !n.prerequisites.some((p) => seen.some((m) => m.id === p));
  seen.filter(leads).forEach(add);
  return out;
}

/** Whether the tile at `i` needs the one before it, so an arrow joins the two. */
export const followsTile = (list: ProgressionNode[], i: number): boolean => i > 0 && !list[i].later && list[i].prerequisites.includes(list[i - 1].id);

/** The skills this one opens the way to, among the stages the village has reached. */
export const leadsTo = (state: GameState, id: string): ProgressionNode[] => NODES.filter((n) => n.tier <= state.progression.tier && n.prerequisites.includes(id));

/** Every skill the village can see, in the order of the tree. */
const visible = (state: GameState) => BRANCHES.flatMap((b) => branchNodes(state, b.id));
const ofKind = (state: GameState, kind: StatusKind) => visible(state).filter((n) => nodeStatus(state, n).kind === kind);

/** What the village can learn this minute: the work is done and the Renown is there. */
export const learnNow = (state: GameState) => ofKind(state, 'ready');
/** The work is done, but the village has too little Renown. */
export const waitingForRenown = (state: GameState) => ofKind(state, 'poor');

/** The id under which the menu knows a stage of the village (a tier). */
export const stageId = (tier: number) => `stage-${tier}`;

/** What the menu opens on: something to learn now, else what waits for Renown, else the skill nearest done, else the next stage. */
export function suggestedPick(state: GameState): string {
  const ready = learnNow(state)[0] ?? waitingForRenown(state)[0];
  if (ready) return ready.id;
  const share = (n: ProgressionNode) => {
    const deed = deedProgress(state, n.id);
    return deed.reduce((sum, p) => sum + Math.min(1, p.have / p.need), 0) / deed.length;
  };
  const nearest = ofKind(state, 'todo').sort((a, b) => share(b) - share(a))[0];
  return nearest?.id ?? stageId(Math.min(state.progression.tier + 1, TIERS.length - 1));
}

/** What learning a skill gives the village, in plain words. */
export function nodeGives(node: ProgressionNode): { icon: IconName; text: string }[] {
  return node.grants.flatMap((g): { icon: IconName; text: string }[] => {
    switch (g.kind) {
      case 'building':
        return g.building === 'street' ? [{ icon: 'path', text: 'Draw new paths' }] : [{ icon: 'build', text: `Build: ${BUILDING_LABELS[g.building]}` }];
      case 'job':
        return [{ icon: g.job as Job, text: `New job: ${JOB_LABELS[g.job as Job]}` }];
      case 'housePart':
        return HOUSE_UPGRADES.filter((u) => u.node === node.id).map((u) => ({ icon: 'village', text: `For houses: ${u.label}` }));
      case 'rule':
        return g.modifier === 'spoilageMultiplier' ? [{ icon: 'stockpile', text: `Food spoils ${Math.round((1 - g.value) * 100)}% slower` }] : [];
    }
  });
}

/** Tiles this near in height are in one row: the picked one sits an art pixel lower. */
const ROW_SLACK = 12;

/** Where a key moves the focus among tiles laid out in rows, or null for a key that moves nothing. */
export function gridStep(at: { left: number; top: number }[], i: number, key: string): number | null {
  const last = at.length - 1;
  if (key === 'Home') return 0;
  if (key === 'End') return last;
  if (key === 'ArrowLeft') return Math.max(0, i - 1);
  if (key === 'ArrowRight') return Math.min(last, i + 1);
  if (key !== 'ArrowUp' && key !== 'ArrowDown') return null;
  const way = key === 'ArrowDown' ? 1 : -1;
  // How far each tile lies in the way of the key: the nearest row first, then the nearest tile in it.
  const rows = at.map((t) => (t.top - at[i].top) * way);
  const next = Math.min(...rows.filter((d) => d > ROW_SLACK));
  let best = i;
  rows.forEach((d, j) => {
    if (Math.abs(d - next) <= ROW_SLACK && (best === i || Math.abs(at[j].left - at[i].left) < Math.abs(at[best].left - at[i].left))) best = j;
  });
  return best;
}
