import { isChurch } from './churches';
import data from './progression.json';
import { activeFamilies, addLog, type GameState } from './state';
import { grantRenown } from './renown';
import type { BuildingKind } from './map';
import type { Resource } from './state';

/** What can be locked: a building, or drawing paths. */
export type Unlockable = BuildingKind | 'street';

/** What each unlockable is called in the village's own words. */
export const UNLOCK_NAMES: Record<Unlockable, string> = {
  house: 'house',
  field: 'field',
  woodcutterHut: 'woodcutter’s hut',
  reedBed: 'reed bed',
  clayPit: 'clay pit',
  storehouse: 'storehouse',
  green: 'village green',
  quarry: 'stone quarry',
  gatherersHut: 'gatherer’s hut',
  spinningHouse: 'spinning house',
  sheepfold: 'sheepfold',
  embroideryWorkshop: 'embroidery workshop',
  cowshed: 'cowshed',
  dairy: 'dairy',
  saltWorks: 'salt works',
  fishPond: 'fish pond',
  carverWorkshop: 'carver’s workshop',
  orchard: 'orchard',
  still: 'still',
  vineyard: 'vineyard',
  goosePen: 'goose pen',
  pressHouse: 'press house',
  bridge: 'bridge',
  well: 'well',
  mill: 'mill',
  bakery: 'bakery',
  waysideCross: 'wayside cross',
  bench: 'bench',
  flowerBed: 'flower bed',
  fence: 'fence',
  noticeBoard: 'notice board',
  maypole: 'maypole',
  villageSign: 'village sign',
  catholicChurch: 'Roman Catholic church',
  reformedChurch: 'Reformed church',
  unitarianChurch: 'Unitarian church',
  lutheranChurch: 'Lutheran church',
  orthodoxChurch: 'Orthodox church',
  greekCatholicChurch: 'Greek Catholic church',
  villageHall: 'village barn',
  street: 'paths',
};

export interface Progress {
  text: string;
  have: number;
  need: number;
  /** What a tier counts: families, houses, festivals or a kind of building. */
  what?: 'families' | 'houses' | 'festivals' | BuildingKind;
}

/** What a node can give the village. */
export type Grant =
  | { kind: 'building'; building: BuildingKind | 'street' }
  | { kind: 'job'; job: string }
  | { kind: 'housePart'; part: string }
  | { kind: 'rule'; modifier: string; value: number };

/** The hand work that makes a node available: the same counters behind the old unlocks. */
export interface Deed {
  /** Lifetime amounts gathered by hand. */
  gathered?: Partial<Record<Resource, number>>;
  /** Buildings finished since the game began. */
  built?: Partial<Record<BuildingKind, number>>;
  /** Finished houses standing in the village. */
  houses?: number;
  /** Finished churches standing, of any kind. */
  churches?: number;
  /** Festivals held. */
  festivals?: number;
  /** Any one of these will do. */
  anyOf?: Deed[];
}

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
  /** How the village name sign looks at this tier. */
  sign: SignStyle;
  /** What the village's barn has grown into at this tier. */
  hall: HallStage;
}

/** The barn grows with the village, in the same place: a barn, a village barn, a village hall and a town hall. */
export interface HallStage {
  en: string;
  hu: string;
  /** What it holds beyond the plain stores (`balance.storage.base`). */
  storage: number;
}

/** The village name sign grows with the tier: a wooden board, a carved sign, a painted sign with a roof, then a market town's. */
export type SignStyle = 'board' | 'carved' | 'painted' | 'market';
const SIGN_STYLES: readonly string[] = ['board', 'carved', 'painted', 'market'];

export interface ProgressionData {
  /** How much of the next tier's requirements (0 to 1) makes it a goal in the strip. */
  tierCloseFraction: number;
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
  /** Indexes of the tiers just reached that the screen has not yet celebrated, oldest first (one day can reach several). */
  promoted?: number[];
  /** The highest tier whose Renown is already given, so a tier the dev menu lowered does not pay again. */
  paidTier?: number;
  /** The tier the last season summary spoke of, so a new tier is told there once. */
  toldTier?: number;
}

const DATA = data as ProgressionData;
export const BRANCHES = DATA.branches;
export const TIERS = DATA.tiers;
export const NODES = DATA.nodes;

/** How every line about a learned node opens, and what ties the ones of one day together. */
const LEARNED = 'The village learned';

/** Nodes by id: `ruleModifier` looks them up in the daily forecast. */
const NODE_BY_ID = new Map(NODES.map((n) => [n.id, n]));

export function nodeById(id: string): ProgressionNode {
  const node = NODE_BY_ID.get(id);
  if (!node) throw new Error(`Unknown progression node: ${id}`);
  return node;
}

/** What the village's barn is at its present tier. */
export const hallStage = (state: Pick<GameState, 'progression'>): HallStage => TIERS[state.progression.tier].hall;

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
    if (!n.later && !Object.keys(n.deed).length) out.push(`node ${n.id}: needs a deed (or later: true)`);
    if (!Number.isInteger(n.renownCost) || n.renownCost < 0) out.push(`node ${n.id}: Renown cost must be a whole number, not negative`);
  }
  if (!(d.tierCloseFraction >= 0 && d.tierCloseFraction <= 1)) out.push('tierCloseFraction must be between 0 and 1');
  for (const t of d.tiers) {
    if (!SIGN_STYLES.includes(t.sign)) out.push(`tier ${t.id}: unknown sign ${t.sign}`);
    for (const kind of Object.keys(t.requirements.buildings ?? {})) if (!buildingKinds.includes(kind)) out.push(`tier ${t.id}: unknown building ${kind}`);
  }
  return out;
}

const GATHER_VERB: Partial<Record<Resource, (n: number) => string>> = {
  wood: (n) => `Chop ${n} wood`,
  stone: (n) => `Gather ${n} stone`,
  food: (n) => `Pick ${n} berries`,
};

/** What a deed asks for and how far the village has got, one entry per requirement. */
export function ruleProgress(state: GameState, rule: Deed): Progress[] {
  const out: Progress[] = [];
  for (const [r, need] of Object.entries(rule.gathered ?? {}) as [Resource, number][]) {
    out.push({ text: (GATHER_VERB[r] ?? ((n: number) => `Gather ${n} ${r}`))(need), have: Math.floor(state.gathered[r] ?? 0), need });
  }
  for (const [kind, need] of Object.entries(rule.built ?? {}) as [BuildingKind, number][]) {
    const what = kind === 'house' ? (need === 1 ? 'a new house' : `${need} new houses`) : `${need} ${UNLOCK_NAMES[kind]}`;
    // Fields join into one another, so it is the land that counts.
    const text = kind === 'field' ? `Sow ${need} ${need === 1 ? 'field’s' : 'fields’'} worth of land (225 m² each)` : `Build ${what}`;
    out.push({ text, have: Math.min(need, state.built[kind] ?? 0), need });
  }
  const standing = (test: (kind: BuildingKind) => boolean, need: number) => Math.min(need, state.buildings.filter((b) => b.done && test(b.kind)).length);
  if (rule.houses) out.push({ text: `Have ${plural(rule.houses, 'a house', `${rule.houses} houses`)}`, have: standing((k) => k === 'house', rule.houses), need: rule.houses });
  if (rule.churches) out.push({ text: `Have ${plural(rule.churches, 'a church', `${rule.churches} churches`)}`, have: standing(isChurch, rule.churches), need: rule.churches });
  if (rule.festivals) out.push({ text: `Hold ${plural(rule.festivals, 'a festival', `${rule.festivals} festivals`)}`, have: Math.min(rule.festivals, state.festival.held ?? 0), need: rule.festivals });
  if (rule.anyOf) out.push(anyProgress(rule.anyOf.map((r) => ruleProgress(state, r))));
  return out;
}

/** One line for a choice of deeds: a met one if there is one, else the first, under the words for all of them. */
function anyProgress(choices: Progress[][]): Progress {
  const text = choices.map((c, i) => c.map((p) => (i ? p.text.replace(/^Have /, '') : p.text)).join(' and ')).join(' or ');
  const met = choices.find((c) => c.every((p) => p.have >= p.need));
  const { have, need } = (met ?? choices[0])[0];
  return { text, have, need };
}

/** What the node's deed asks for and how far the village has got; empty for a placeholder. */
export function deedProgress(state: GameState, id: string): Progress[] {
  const node = nodeById(id);
  return ruleProgress(state, node.deed);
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
  sheepfold: 'sheepfold',
  embroideryWorkshop: 'embroidery workshop',
  cowshed: 'cowshed',
  dairy: 'dairy',
  saltWorks: 'salt works',
  fishPond: 'fish pond',
  carverWorkshop: 'carver’s workshop',
  orchard: 'orchard',
  still: 'still',
  vineyard: 'vineyard',
  goosePen: 'goose pen',
  pressHouse: 'press house',
  storehouse: 'storehouse',
  woodcutterHut: 'woodcutter’s hut',
  quarry: 'stone quarry',
  gatherersHut: 'gatherer’s hut',
  reedBed: 'reed bed',
  clayPit: 'clay pit',
  field: 'field',
  well: 'well',
  mill: 'mill',
  bakery: 'bakery',
};

export interface TierProgress {
  current: ProgressionTier;
  /** The tier the village is working towards; absent at the top. */
  next?: ProgressionTier;
  requirements: Progress[];
  /** Every requirement of the next tier holds. */
  met: boolean;
}

/** How the village stands against one tier's requirements. */
export function tierRequirements(state: GameState, index: number): Progress[] {
  const req = TIERS[index]?.requirements ?? {};
  const requirements: Progress[] = [];
  if (req.families) requirements.push({ text: `${req.families} families`, have: Math.min(req.families, activeFamilies(state).length), need: req.families, what: 'families' });
  if (req.houses) {
    const houses = state.buildings.filter((b) => b.kind === 'house' && b.done).length;
    requirements.push({ text: `${req.houses} houses`, have: Math.min(req.houses, houses), need: req.houses, what: 'houses' });
  }
  for (const [kind, need] of Object.entries(req.buildings ?? {}) as [BuildingKind, number][]) {
    const have = state.buildings.filter((b) => b.kind === kind && b.done).length;
    const name = KIND_NAMES[kind] ?? kind;
    const text = need === 1 ? `A ${name}` : `${need} ${name}s`;
    requirements.push({ text, have: Math.min(need, have), need, what: kind });
  }
  if (req.festivals) requirements.push({ text: `${req.festivals} ${plural(req.festivals, 'festival', 'festivals')} held`, have: Math.min(req.festivals, state.festival.held ?? 0), need: req.festivals, what: 'festivals' });
  return requirements;
}

/** How the village stands against the next tier's requirements. */
export function tierProgress(state: GameState): TierProgress {
  const current = TIERS[state.progression.tier];
  const next = TIERS[state.progression.tier + 1];
  if (!next) return { current, requirements: [], met: false };
  const requirements = tierRequirements(state, state.progression.tier + 1);
  return { current, next, requirements, met: requirements.every((r) => r.have >= r.need) };
}

/** The next tier as a goal for the strip, once the village is close (data: `tierCloseFraction`); null when far, met or at the top. */
export function tierGoal(state: GameState): { text: string; have: number; need: number } | null {
  const p = tierProgress(state);
  if (!p.next || p.met) return null;
  if (p.requirements.length === 0) return null;
  // Each requirement counts the same, whatever its size (10 houses must not drown out one festival).
  const share = p.requirements.reduce((a, r) => a + r.have / r.need, 0) / p.requirements.length;
  if (share < DATA.tierCloseFraction) return null;
  const need = 100;
  return { text: `Grow into a ${p.next.name.en.toLowerCase()}`, have: Math.floor(share * need), need };
}

/** Drops the tier the screen has just celebrated, leaving any queued behind it. */
export function dismissPromotion(state: GameState): void {
  const queue = state.progression.promoted;
  if (!queue) return;
  queue.shift();
  if (queue.length === 0) state.progression.promoted = undefined;
}

/** A line for the season summary naming every tier gained since the last one told; null when there is none. Marking them told is the caller's job. */
export function tierSummary(state: GameState): string | null {
  const p = state.progression;
  const gained = TIERS.slice((p.toldTier ?? p.tier) + 1, p.tier + 1).map((t) => `${t.name.en.toLowerCase()} (${t.name.hu})`);
  if (gained.length === 0) return null;
  if (gained.length === 1) return `${state.villageName} is now a ${gained[0]}.`;
  return `${state.villageName} has grown into a ${gained.join(', then a ')}.`;
}

/** A new game starts at the homestead with nothing learned. */
export const newProgression = (): ProgressionState => ({ tier: 0, taken: [], toldTier: 0 });


/** The product of every taken node's rule of this kind (1 when none applies). */
export function ruleModifier(state: Pick<GameState, 'progression'>, modifier: string): number {
  let value = 1;
  for (const id of state.progression.taken) {
    const node = NODE_BY_ID.get(id); // an id removed from the data is ignored, not a crash
    for (const g of node?.grants ?? []) if (g.kind === 'rule' && g.modifier === modifier) value *= g.value;
  }
  return value;
}

/** Takes a node: spends Renown, records it, applies its grants. Returns why not, or null. */
export function learnNode(state: GameState, id: string): string | null {
  const node = NODE_BY_ID.get(id);
  if (!node) return 'Nothing like that to learn';
  const st = nodeState(state, id);
  if (st === 'taken') return `${node.name} is already learned`;
  if (st === 'hidden') return `The village is not ready for ${node.name} yet`;
  if (node.later) return `${node.name} is not possible yet`;
  const missing = node.prerequisites.find((p) => !state.progression.taken.includes(p));
  if (missing) return `Learn ${nodeById(missing).name} first`;
  const open = deedProgress(state, id).find((p) => p.have < p.need);
  if (open) return `${open.text} first`;
  if (state.renown < node.renownCost) return `Needs ${node.renownCost} Renown`;
  state.renown -= node.renownCost;
  state.progression.taken.push(id);
  // Building grants are read from the taken nodes (`isUnlocked`); job and housePart grants have no consumers yet, and rule grants are read through `ruleModifier`.
  addLog(state, 'learned', `${LEARNED}: ${node.name}.`, { chronicle: true, topic: LEARNED });
  return null;
}

/** Moves the village up every tier whose requirements it meets: Renown, chronicle entry and a notice for the screen. */
export function checkTier(state: GameState): void {
  for (let p = tierProgress(state); p.next && p.met; p = tierProgress(state)) {
    state.progression.tier++;
    (state.progression.promoted ??= []).push(state.progression.tier);
    addLog(state, 'growth', `${state.villageName} grew from ${p.current.name.en} (${p.current.name.hu}) to ${p.next.name.en} (${p.next.name.hu}).`, { chronicle: true, topic: p.next.name.en });
    if (state.buildings.some((b) => b.kind === 'villageHall')) addLog(state, 'growth', `The ${p.current.hall.en.toLowerCase()} has grown into a ${p.next.hall.en.toLowerCase()} (${p.next.hall.hu}).`, { chronicle: true, topic: p.next.name.en });
    if (state.progression.tier > (state.progression.paidTier ?? 0)) {
      state.progression.paidTier = state.progression.tier;
      grantRenown(state, p.next.reward, `reaching ${p.next.name.en} status`, p.next.name.en);
    }
  }
}

/** The node that opens this building (or paths), if any: a building no node grants is open from the start. */
export function nodeGranting(what: Unlockable): ProgressionNode | undefined {
  return NODES.find((n) => !n.later && n.grants.some((g) => g.kind === 'building' && g.building === what));
}

/** Whether the village may build this: anything without a node is open from the start. */
export function isUnlocked(state: Pick<GameState, 'progression'>, what: Unlockable): boolean {
  const node = nodeGranting(what);
  return !node || state.progression.taken.includes(node.id);
}

/** What the taken nodes let the village build, in the order learned. */
export function unlockedList(state: Pick<GameState, 'progression'>): Unlockable[] {
  const out: Unlockable[] = [];
  for (const id of state.progression.taken) {
    for (const g of NODE_BY_ID.get(id)?.grants ?? []) if (g.kind === 'building' && !out.includes(g.building)) out.push(g.building);
  }
  return out;
}

/** Takes the node of every kind of building that already stands, free: a village keeps what it has. */
export function takePresent(state: GameState): void {
  for (const b of state.buildings) {
    const node = nodeGranting(b.kind);
    if (node && !state.progression.taken.includes(node.id)) state.progression.taken.push(node.id);
  }
}

/** Raises the tier to whatever the village's numbers meet: no chronicle entry, no Renown (used for new and old villages that already are what they are). */
export function settleTier(state: GameState): void {
  for (let p = tierProgress(state); p.next && p.met; p = tierProgress(state)) state.progression.tier++;
  state.progression.toldTier = state.progression.tier;
}

/** Names of what reaching a tier opens: the nodes that appear in it (placeholders for later systems left out). */
export function tierOpens(tier: number): string[] {
  return NODES.filter((n) => n.tier === tier && !n.later).map((n) => n.name);
}
