/** Test helpers: what a village needs besides the share before it can claim an identity. Not used by the game. */
import type { BuildingKind } from '../map';
import type { GameState } from '../state';

export function addFinishedChurch(state: GameState, kind: BuildingKind): void {
  state.buildings.push({ id: state.nextId++, kind, x: 5, y: 5, rot: 0, w: 2, h: 4, progress: 1, required: 1, done: true });
}

export function addHeldFestival(state: GameState, id = 'harvest'): void {
  (state.festival.history ??= []).push({ id, day: state.day, held: true, score: 50 });
}
