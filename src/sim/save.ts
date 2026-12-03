import type { GameState } from './state';

const FORMAT = 'falu-save';
const VERSION = 1;

export function serialize(state: GameState): string {
  return JSON.stringify({ format: FORMAT, version: VERSION, state });
}

export function deserialize(json: string): GameState {
  const data = JSON.parse(json);
  if (data?.format !== FORMAT || !data.state) throw new Error('This is not a Falu save');
  if (data.version !== VERSION) throw new Error(`Unsupported save version ${data.version}`);
  return data.state as GameState;
}
