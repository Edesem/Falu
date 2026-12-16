import data from './progression.json';
import { activeFamilies, type GameState } from './state';
import { ruleProgress, type Progress, type UnlockRule } from './unlocks';
import type { BuildingKind } from './map';

/** What a node can give the village. */
export type Grant =
  | { kind: 'building'; building: BuildingKind | 'street' }
  | { kind: 'job'; job: string }
  | { kind: 'housePart'; part: string }
  | { kind: 'rule'; modifier: string; value: number };

/** The hand work that makes a node available: the same counters behind the old unlocks. */
export type Deed = Pick<UnlockRule, 'gathered' | 'built'>;

export interface ProgressionNode {
  id: string;
  name: string;
  branch: string;
  /** Index into `tiers`. */
  tier: number;
  deed: Deed;
  renownCost: number;
  prerequisites: string[];
  grants: Grant[];
  /** A placeholder for a system that does not exist yet: shown, but cannot be taken. */
  later?: boolean;
}

export interface TierRequirements {
  families?: number;
  houses?: number;
  /** Finished buildings of each kind. */
  buildings?: Partial<Record<BuildingKind, number>>;
  /** Festivals held. */
  festivals?: number;
}

export interface ProgressionTier {
  id: string;
  name: { en: string; hu: string };
  requirements: TierRequirements;
  /** Renown for reaching the tier. */
  reward: number;
}

export interface ProgressionData {
  branches: { id: string; name: string }[];
  tiers: ProgressionTier[];
  nodes: ProgressionNode[];
}

export type NodeState = 'hidden' | 'locked' | 'available' | 'taken';

/** The village's standing in the tree. */
export interface ProgressionState {
  /** Index of the tier reached. */
  tier: number;
  /** Ids of the nodes learned. */
  taken: string[];
}

const DATA = data as ProgressionData;
export const BRANCHES = DATA.branches;
export const TIERS = DATA.tiers;
export const NODES = DATA.nodes;

export function nodeById(id: string): ProgressionNode {
  const node = NODES.find((n) => n.id === id);
  if (!node) throw new Error(`Unknown progression node: ${id}`);
  return node;
}

/** Problems with the data (typos in a branch, tier, prerequisite or granted building); empty when it is sound. */
export function validateProgression(d: ProgressionData, buildingKinds: readonly string[]): string[] {
  const out: string[] = [];
  const branches = new Set(d.branches.map((b) => b.id));
  const ids = new Set<string>();
  for (const n of d.nodes) {
    if (ids.has(n.id)) out.push(`duplicate node id ${n.id}`);
    ids.add(n.id);
  }
  for (const n of d.nodes) {
    if (!branches.has(n.branch)) out.push(`node ${n.id}: unknown branch ${n.branch}`);
    if (!Number.isInteger(n.tier) || n.tier < 0 || n.tier >= d.tiers.length) out.push(`node ${n.id}: unknown tier ${n.tier}`);
    for (const p of n.prerequisites) {
      if (p === n.id) out.push(`node ${n.id}: is its own prerequisite (itself)`);
      else if (!ids.has(p)) out.push(`node ${n.id}: unknown prerequisite ${p}`);
      else if (d.nodes.find((m) => m.id === p)!.tier > n.tier) out.push(`node ${n.id}: prerequisite ${p} is in a later tier`);
    }
    for (const g of n.grants) {
      if (g.kind === 'building' && g.building !== 'street' && !buildingKinds.includes(g.building)) out.push(`node ${n.id}: unknown building ${g.building}`);
    }
    for (const kind of Object.keys(n.deed.built ?? {})) if (!buildingKinds.includes(kind)) out.push(`node ${n.id}: deed names unknown building ${kind}`);
    if (!n.later && !n.deed.gathered && !n.deed.built) out.push(`node ${n.id}: needs a deed (or later: true)`);
    if (n.renownCost < 0) out.push(`node ${n.id}: negative Renown cost`);
  }
  for (const t of d.tiers) {
    for (const kind of Object.keys(t.requirements.buildings ?? {})) if (!buildingKinds.includes(kind)) out.push(`tier ${t.id}: unknown building ${kind}`);
  }
  return out;
}

/** What the node's deed asks for and how far the village has got; empty for a placeholder. */
export function deedProgress(state: GameState, id: string): Progress[] {
  const node = nodeById(id);
  return ruleProgress(state, { gathered: node.deed.gathered, built: node.deed.built });
}

/** Where a node stands: hidden (tier not reached), locked (deed or prerequisite missing), available (can be taken) or taken. */
export function nodeState(state: GameState, id: string): NodeState {
  const node = nodeById(id);
  if (state.progression.taken.includes(id)) return 'taken';
  if (node.tier > state.progression.tier) return 'hidden';
  if (node.later) return 'locked';
  if (!node.prerequisites.every((p) => state.progression.taken.includes(p))) return 'locked';
  return deedProgress(state, id).every((p) => p.have >= p.need) ? 'available' : 'locked';
}

const plural = (n: number, one: string, many: string) => (n === 1 ? one : many);

const KIND_NAMES: Partial<Record<BuildingKind, string>> = {
  green: 'village green',
  spinningHouse: 'fonó (spinning house)',
  storehouse: 'storehouse',
  woodcutterHut: 'woodcutter’s hut',
  quarry: 'stone quarry',
  gatherersHut: 'gatherer’s hut',
  reedBed: 'reed bed',
  clayPit: 'clay pit',
  field: 'field',
};

export interface TierProgress {
  current: ProgressionTier;
  /** The tier the village is working towards; absent at the top. */
  next?: ProgressionTier;
  requirements: Progress[];
  /** Every requirement of the next tier holds. */
  met: boolean;
}

/** How the village stands against the next tier's requirements. */
export function tierProgress(state: GameState): TierProgress {
  const current = TIERS[state.progression.tier];
  const next = TIERS[state.progression.tier + 1];
  if (!next) return { current, requirements: [], met: false };
  const req = next.requirements;
  const requirements: Progress[] = [];
  if (req.families) requirements.push({ text: `${req.families} families`, have: Math.min(req.families, activeFamilies(state).length), need: req.families });
  if (req.houses) {
    const houses = state.buildings.filter((b) => b.kind === 'house' && b.done).length;
    requirements.push({ text: `${req.houses} houses`, have: Math.min(req.houses, houses), need: req.houses });
  }
  for (const [kind, need] of Object.entries(req.buildings ?? {}) as [BuildingKind, number][]) {
    const have = state.buildings.filter((b) => b.kind === kind && b.done).length;
    const name = KIND_NAMES[kind] ?? kind;
    const text = need === 1 ? `A ${name}` : `${need} ${name}s`;
    requirements.push({ text, have: Math.min(need, have), need });
  }
  if (req.festivals) requirements.push({ text: `${req.festivals} ${plural(req.festivals, 'festival', 'festivals')} held`, have: Math.min(req.festivals, state.festival.held ?? 0), need: req.festivals });
  return { current, next, requirements, met: requirements.every((r) => r.have >= r.need) };
}

/** A new game starts at the homestead with nothing learned. */
export const newProgression = (): ProgressionState => ({ tier: 0, taken: [] });

