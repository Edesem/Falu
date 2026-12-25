import { openSites, type Site } from './sites';
import balance from './balance.json';
import { canAfford } from './building';
import type { Building, HouseOptions } from './map';
import { DEFAULT_HOUSE } from './map';
import { nodeById } from './progression';
import { RESOURCES, addLog, type GameState, type Resources } from './state';
import { isWorn } from './upkeep';
import { addStock, hasLearned, stockOf } from './workshops';

export type UpgradeId = 'largerHouse' | 'porch' | 'carvedGate' | 'whitewash' | 'shingleRoof' | 'thatchRoof';
/** What builders can be at on a finished house: an upgrade, or mending a worn one. */
export type HouseWorkId = UpgradeId | 'repair';

export interface UpgradeSpec {
  id: UpgradeId;
  label: string;
  /** The Know-how node that opens it. */
  node: string;
  /** Builder points to raise it (a house is 300). */
  points: number;
  cost: Partial<Resources>;
  /** A price in products, taken instead of `cost` whenever the stores hold all of it (carvings for a gate). */
  altCost?: Price;
}

/** Amounts of resources or products. */
export type Price = Partial<Record<string, number>>;

/** An upgrade the builders are raising on a finished house; the house shows the old look until it is done. */
export interface PendingUpgrade {
  id: HouseWorkId;
  progress: number;
  required: number;
  /** The chosen colour (whitewash). */
  value?: string;
  /** The text carved on a gate. */
  inscription?: string;
  /** What was paid, when it was not the upgrade's usual cost. */
  paid?: Price;
}

export const HOUSE_UPGRADES = balance.houseUpgrades.list as UpgradeSpec[];
export const WASH_COLOURS = balance.houseUpgrades.washColours as Record<string, string>;

/** Mending a worn house needs no Know-how, so it is not in the list of upgrades. */
export const REPAIR = { id: 'repair' as const, label: 'Repair', points: balance.upkeep.repair.points, cost: balance.upkeep.repair.cost as Partial<Resources> };
export const houseWork = (id: HouseWorkId): { label: string; cost: Partial<Resources> } => (id === 'repair' ? REPAIR : specOf(id)!);

const specOf = (id: string): UpgradeSpec | undefined => HOUSE_UPGRADES.find((u) => u.id === id);
/** Upgrades that lay new walls or a new roof, and so leave the house sound. */
const RENEWS: HouseWorkId[] = ['repair', 'largerHouse', 'whitewash', 'shingleRoof', 'thatchRoof'];
export const renewsHouse = (id: HouseWorkId): boolean => RENEWS.includes(id);
const busyWith = (u: PendingUpgrade) => (u.id === 'repair' ? 'The builders are already repairing this house' : `The builders are already raising a ${houseWork(u.id).label.toLowerCase()} here`);

export function upgradeCost(id: UpgradeId): Partial<Resources> {
  return { ...specOf(id)!.cost };
}

const holds = (state: GameState, price: Price) => Object.entries(price).every(([id, n]) => stockOf(state, id) >= n!);

/** What ordering the upgrade would take from the stores as they are now. */
export function housePrice(state: GameState, id: UpgradeId): Price {
  const spec = specOf(id)!;
  return spec.altCost && holds(state, spec.altCost) ? spec.altCost : spec.cost;
}

/** The other price of an upgrade, once the village can make its goods but does not hold them all yet. */
export function otherPrice(state: GameState, id: UpgradeId): Price | null {
  const alt = specOf(id)!.altCost;
  return alt && !holds(state, alt) && Object.keys(alt).every((good) => hasLearned(state, good)) ? alt : null;
}

/** Whether the house is Saxon: any house of a Saxon village, else by the family in it, or the one that last made it theirs. */
export function isSaxonHouse(state: GameState, b: Building): boolean {
  if (b.kind !== 'house') return false;
  const family = state.families.find((f) => f.id === b.familyId);
  return state.identity === 'saxon' || (family ? family.culture : b.prideCulture) === 'saxon';
}

/** The upgrades that change what a roof is made of. */
export const isRoofUpgrade = (id: HouseWorkId): boolean => id === 'shingleRoof' || id === 'thatchRoof';

/** Why this house cannot take the upgrade as it stands (already has it), or null. */
function haveProblem(house: HouseOptions, id: UpgradeId, value?: string): string | null {
  const has =
    (id === 'largerHouse' && house.size === 'large') ||
    (id === 'porch' && house.porch) ||
    (id === 'carvedGate' && house.gate) ||
    (id === 'shingleRoof' && house.roof === 'shingle') ||
    (id === 'thatchRoof' && house.roof === 'thatch') ||
    (id === 'whitewash' && house.wash === value);
  return has ? 'This house already has that' : null;
}

/** Whether the house already has all this upgrade gives. A whitewash never does: there is always another colour. */
export const houseHas = (house: HouseOptions, id: UpgradeId): boolean => id !== 'whitewash' && haveProblem(house, id) !== null;

const inscriptionOf = (id: UpgradeId, inscription?: string): string => (id === 'carvedGate' ? (inscription ?? '').trim() : '');

/** Why `upgradeHouse` would refuse this order, or null. Changes nothing, so the house card can ask before the player does. */
export function upgradeProblem(state: GameState, buildingId: number, id: UpgradeId, value?: string, inscription?: string): string | null {
  const b = state.buildings.find((x) => x.id === buildingId);
  if (!b) return 'No such house';
  if (b.kind !== 'house') return 'Only houses can be upgraded';
  if (!b.done) return 'Wait until the house is finished';
  const spec = specOf(id);
  if (!spec) return 'No such upgrade';
  if (b.upgrade) return busyWith(b.upgrade);
  if (isRoofUpgrade(id) && isSaxonHouse(state, b)) return 'A Saxon house always has a red shingle roof';
  if (!state.progression.taken.includes(spec.node)) return `Learn ${nodeById(spec.node).name} first`;
  if (id === 'whitewash' && (!value || !Object.hasOwn(WASH_COLOURS, value))) return 'Choose one of the whitewash colours';
  if ([...inscriptionOf(id, inscription)].length > balance.houseUpgrades.maxInscription) return `The inscription is too long (at most ${balance.houseUpgrades.maxInscription} letters)`;
  const have = haveProblem(b.house ?? DEFAULT_HOUSE, id, value);
  if (have) return have;
  return holds(state, housePrice(state, id)) ? null : 'Not enough materials';
}

/** The player orders an upgrade on a finished house: checked and paid now, raised by builders over the next days. */
export function upgradeHouse(state: GameState, buildingId: number, id: UpgradeId, value?: string, inscription?: string): string | null {
  const problem = upgradeProblem(state, buildingId, id, value, inscription);
  if (problem) return problem;
  const b = state.buildings.find((x) => x.id === buildingId)!;
  const spec = specOf(id)!;
  const price = housePrice(state, id);
  for (const [good, n] of Object.entries(price)) addStock(state, good, -n!);
  const pending: PendingUpgrade = { id, progress: 0, required: spec.points };
  if (price !== spec.cost) pending.paid = { ...price };
  if (id === 'whitewash') pending.value = value;
  const text = inscriptionOf(id, inscription);
  if (text) pending.inscription = text;
  b.upgrade = pending;
  return null;
}

/** Why `repairHouse` would refuse, or null. */
export function repairProblem(state: GameState, buildingId: number): string | null {
  const b = state.buildings.find((x) => x.id === buildingId);
  if (!b) return 'No such house';
  if (b.upgrade) return busyWith(b.upgrade);
  if (!isWorn(state, b)) return 'This house is in good repair';
  return canAfford(state, REPAIR.cost) ? null : 'Not enough materials';
}

/** The player orders a worn house mended: paid now, done by builders like an upgrade. */
export function repairHouse(state: GameState, buildingId: number): string | null {
  const problem = repairProblem(state, buildingId);
  if (problem) return problem;
  for (const r of RESOURCES) state.resources[r] -= REPAIR.cost[r] ?? 0;
  state.buildings.find((x) => x.id === buildingId)!.upgrade = { id: 'repair', progress: 0, required: REPAIR.points };
  return null;
}

/** Calls off a pending upgrade: the materials come back in full (nothing was built that could be kept). */
export function cancelHouseUpgrade(state: GameState, buildingId: number): string | null {
  const b = state.buildings.find((x) => x.id === buildingId);
  const u = b?.upgrade;
  if (!b || !u) return 'Nothing to call off here';
  for (const [good, n] of Object.entries(u.paid ?? houseWork(u.id).cost)) addStock(state, good, n!);
  delete b.upgrade;
  return null;
}

/** Gives builder points to the oldest pending upgrade first; returns the points left over. Finished ones change the house. */
export function applyUpgradeWork(state: GameState, points: number): number {
  for (const b of state.buildings) {
    const u = b.upgrade;
    if (!u || !b.done) continue;
    // A house that turned Saxon since the order keeps its red shingle: nothing to raise, so the materials go back.
    if (isRoofUpgrade(u.id) && isSaxonHouse(state, b)) {
      cancelHouseUpgrade(state, b.id);
      continue;
    }
    if (points <= 0) break;
    const spent = Math.min(points, u.required - u.progress);
    u.progress += spent;
    points -= spent;
    if (u.progress >= u.required - 1e-9) finishUpgrade(state, b, u);
  }
  return points;
}

function finishUpgrade(state: GameState, b: Building, u: PendingUpgrade): void {
  const h = (b.house = { ...(b.house ?? DEFAULT_HOUSE) });
  if (u.id === 'largerHouse') h.size = 'large';
  else if (u.id === 'porch') h.porch = true;
  else if (u.id === 'carvedGate') {
    h.gate = true;
    if (u.inscription) h.inscription = u.inscription;
  } else if (u.id === 'whitewash') h.wash = u.value;
  else if (u.id !== 'repair') h.roof = u.id === 'shingleRoof' ? 'shingle' : 'thatch';
  if (renewsHouse(u.id)) b.repairedOn = state.day;
  delete b.upgrade;
  const fam = state.families.find((f) => f.id === b.familyId);
  const house = fam ? `The ${fam.surname} house` : 'A house';
  addLog(state, 'house', u.id === 'repair' ? `${house} is in good repair again.` : `${house} has a new ${houseWork(u.id).label.toLowerCase()}.`);
}

/** Where the builders with the job work now: the oldest open site, else a house being upgraded (the order `applyBuilderWork` gives points in). */
export function builderSite(state: Pick<GameState, 'buildings' | 'plots'>): Site | undefined {
  return openSites(state)[0] ?? state.buildings.find((b) => b.done && b.upgrade);
}

/** Whether any upgrade is waiting for builders. */
export function hasPendingUpgrade(state: Pick<GameState, 'buildings'>): boolean {
  return state.buildings.some((b) => b.done && b.upgrade);
}

/** Percent done of the upgrade on a house (whole, never 100 before it is finished). */
export function upgradePercent(u: PendingUpgrade): number {
  return Math.min(99, Math.floor((u.progress / u.required) * 100 + 1e-9));
}
