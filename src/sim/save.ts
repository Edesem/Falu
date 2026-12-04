import balance from './balance.json';
import start from './start.json';
import { generateNodes } from './nodes';
import { activeFamilies, marryFoundingCouple, villageLocation, type GameState } from './state';

const FORMAT = 'falu-save';
const VERSION = 4;

export function serialize(state: GameState): string {
  return JSON.stringify({ format: FORMAT, version: VERSION, state });
}

export function deserialize(json: string): GameState {
  const data = JSON.parse(json);
  if (data?.format !== FORMAT || !data.state) throw new Error('This is not a Falu save');
  if (data.version !== 1 && data.version !== 2 && data.version !== 3 && data.version !== VERSION) throw new Error(`Unsupported save version ${data.version}`);
  const state = data.state as GameState;
  // Saves from before villages had names.
  state.villageName ??= start.defaultVillageName;
  state.location ??= villageLocation(1);
  // Version 1 saves come from before marriages: each family's first two members are its couple.
  if (data.version === 1) {
    // Departures before this version were already told in their season.
    const seasonStart = state.day - (state.day % balance.daysPerSeason);
    for (const f of state.families) if (f.leftOnDay !== undefined && f.leftOnDay < seasonStart) f.departureTold = true;
    for (const f of activeFamilies(state)) marryFoundingCouple(state, f.id);
  }
  // Version 2 saves come from before stone and gatherable nodes: lay them out from the seed.
  if (data.version < 3) {
    state.resources.stone ??= 0;
    if (state.summary) state.summary.stone ??= state.resources.stone;
    state.nodes = generateNodes(state.map, state.rngSeed);
  }
  // Version 4 added direct orders (`Villager.task`), which is optional: older saves need no change.
  return state;
}
