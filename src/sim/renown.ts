import { addLog, type GameState } from './state';

/** Adds Renown and writes a chronicle line saying why. Amounts that are not positive are ignored. */
export function grantRenown(state: GameState, amount: number, reason: string): void {
  if (!(amount > 0)) return;
  state.renown += amount;
  addLog(state, `The village earned ${amount} Renown: ${reason}.`, true);
}
