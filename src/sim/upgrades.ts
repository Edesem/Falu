/**
 * The bought upgrades' levels and what they are worth. A leaf module, so that the work modules can ask without
 * reaching up into the market (`purchases.ts` does the buying).
 */
import balance from './balance.json';
import type { GameState } from './state';

export const UPGRADE_IDS = ['seed', 'tools'] as const;
export type UpgradeId = (typeof UPGRADE_IDS)[number];
const P = balance.purchases;

export const upgradeLevel = (state: GameState, id: UpgradeId): number => state.purchases?.[id] ?? 0;
/** The extra output a bought upgrade gives (a fraction, 0.1 = +10%). */
export const purchaseBonus = (state: GameState, id: UpgradeId): number => upgradeLevel(state, id) * P[id].bonus;
/** Coins the next level costs; each level costs one more base price. */
export const upgradeCost = (state: GameState, id: UpgradeId): number => P[id].cost * (upgradeLevel(state, id) + 1);
