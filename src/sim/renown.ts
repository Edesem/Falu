import { capitalise } from './calendar';
import { addLog, type GameState } from './state';

/** Adds Renown and writes a chronicle line saying why; `topic` ties it to the lines of what earned it. Amounts that are not positive are ignored. */
export function grantRenown(state: GameState, amount: number, reason: string, topic?: string): void {
  if (!Number.isFinite(amount) || amount < 1) return;
  amount = Math.floor(amount);
  state.renown += amount;
  addLog(state, 'renown', `${capitalise(reason)} (+${amount} Renown).`, { chronicle: true, topic });
}
