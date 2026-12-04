import { activeFamilies, type GameState } from '../sim/state';

export type SoundEvent =
  | 'placed'
  | 'built'
  | 'familyJoined'
  | 'familyLeft'
  | 'season'
  | 'market'
  | 'festival'
  | 'festivalCancelled'
  | 'decision'
  | 'refused';

/** The few facts about the game that sounds react to. */
export interface Snapshot {
  sites: number;
  streets: number;
  built: number;
  families: number;
  summary: boolean;
  market: boolean;
  festival: 'none' | 'held' | 'cancelled';
  decisions: number;
}

export function takeSnapshot(state: GameState): Snapshot {
  const result = state.festival.result;
  return {
    sites: state.buildings.length + state.plots.length,
    streets: state.map.paths.reduce((n, p) => n + p.points.length, 0),
    built: state.buildings.filter((b) => b.done).length,
    families: activeFamilies(state).length,
    summary: state.summary !== undefined,
    market: state.market?.open === true,
    festival: result ? (result.held ? 'held' : 'cancelled') : 'none',
    decisions: state.decisions.length,
  };
}

/** What should be heard when the game goes from `a` to `b`. */
export function soundEventsBetween(a: Snapshot, b: Snapshot): SoundEvent[] {
  const out: SoundEvent[] = [];
  if (b.sites > a.sites || b.streets > a.streets) out.push('placed');
  if (b.built > a.built) out.push('built');
  if (b.families > a.families) out.push('familyJoined');
  if (b.families < a.families) out.push('familyLeft');
  if (b.summary && !a.summary) out.push('season');
  if (b.market && !a.market) out.push('market');
  if (b.festival !== a.festival && b.festival !== 'none') {
    out.push(b.festival === 'held' ? 'festival' : 'festivalCancelled');
  }
  if (b.decisions > a.decisions) out.push('decision');
  return out;
}
