/** How hard the neighbouring villages compete, as the player set it (`settings.competition`). */
import type { GameState } from './state';

/** Whether the village is judged against its neighbours at all. */
export const competes = (state: GameState): boolean => state.settings.competition !== 'off';

/** Whether neighbours also rival the village for what it has. */
export const ambitious = (state: GameState): boolean => state.settings.competition === 'ambitious';
