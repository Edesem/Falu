import start from './start.json';
import { activeFamilies, marryFoundingCouple, villageLocation, type GameState } from './state';

const FORMAT = 'falu-save';
const VERSION = 1;

export function serialize(state: GameState): string {
  return JSON.stringify({ format: FORMAT, version: VERSION, state });
}

export function deserialize(json: string): GameState {
  const data = JSON.parse(json);
  if (data?.format !== FORMAT || !data.state) throw new Error('This is not a Falu save');
  if (data.version !== VERSION) throw new Error(`Unsupported save version ${data.version}`);
  const state = data.state as GameState;
  // Saves from before villages had names.
  state.villageName ??= start.defaultVillageName;
  state.location ??= villageLocation(1);
  // Saves from before marriages: each family's first two members are its couple.
  if (!state.villagers.some((v) => v.spouseId !== undefined)) {
    for (const f of activeFamilies(state)) marryFoundingCouple(state, f.id);
  }
  return state;
}
