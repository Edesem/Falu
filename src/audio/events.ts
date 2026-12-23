import { festivalOrHarvest } from '../sim/festival';
import { activeFamilies, type GameState } from '../sim/state';

export type SoundEvent =
  | 'placed'
  | 'built'
  | 'familyJoined'
  | 'familyLeft'
  | 'season'
  | 'market'
  | 'festival'
  | 'carol'
  | 'festivalCancelled'
  | 'decision'
  | 'event'
  | 'renown'
  | 'tierUp'
  | 'refused';

/** The few facts about the game that sounds react to. */
export interface Snapshot {
  /** Ids of the buildings and of the plots, so a cancelled site and a new one in the same interval still count. */
  siteIds: readonly string[];
  /** The paths as `id:controlPoints` pairs, so a redrawn path counts even when the point total is the same. */
  streets: string;
  built: number;
  families: number;
  summary: boolean;
  market: boolean;
  festival: 'none' | 'held' | 'cancelled';
  /** Which festival the result card is about: one held while the last card is unread waits its turn. */
  festivalId: string | undefined;
  /** The festival held is one that is heard as a carol (`sound` in the festival data). */
  carol: boolean;
  decisions: number;
  /** Which event card is open, if one is: a card that follows another is a new one. */
  event: string | undefined;
  renown: number;
  /** Index of the village tier reached. */
  /** The tier whose card is up, if any. */
  tierCard?: number;
}

export function takeSnapshot(state: GameState): Snapshot {
  const result = state.festival.result;
  const card = state.events.pending;
  return {
    siteIds: [...state.buildings.map((b) => `b${b.id}`), ...state.plots.map((p) => `p${p.id}`)],
    streets: state.map.paths.map((p) => `${p.id}:${p.points.length}`).join(','),
    built: state.buildings.filter((b) => b.done).length,
    families: activeFamilies(state).length,
    summary: state.summary !== undefined,
    market: state.market?.open === true,
    festival: result ? (result.held ? 'held' : 'cancelled') : 'none',
    festivalId: result?.id,
    carol: result?.held === true && festivalOrHarvest(result.id).sound === 'carol',
    decisions: state.decisions.length,
    event: card && `${card.id}:${card.day}:${card.placeId ?? ''}`,
    renown: state.renown,
    tierCard: state.progression.promoted?.[0],
  };
}

/** Whether `b` has a path `a` lacked, or one with more control points (a removal alone is not a placement). */
function streetsGrew(a: string, b: string): boolean {
  if (a === b) return false;
  const before = new Map(a ? a.split(',').map((s) => s.split(':') as [string, string]) : []);
  return b.split(',').some((s) => {
    if (!s) return false;
    const [id, n] = s.split(':');
    const was = before.get(id);
    return was === undefined || Number(n) > Number(was);
  });
}

/** What should be heard when the game goes from `a` to `b`. */
export function soundEventsBetween(a: Snapshot, b: Snapshot): SoundEvent[] {
  const out: SoundEvent[] = [];
  const had = new Set(a.siteIds);
  if (b.siteIds.some((id) => !had.has(id)) || streetsGrew(a.streets, b.streets)) out.push('placed');
  if (b.built > a.built) out.push('built');
  if (b.families > a.families) out.push('familyJoined');
  if (b.families < a.families) out.push('familyLeft');
  if (b.summary && !a.summary) out.push('season');
  if (b.market && !a.market) out.push('market');
  if ((b.festival !== a.festival || b.festivalId !== a.festivalId) && b.festival !== 'none') {
    out.push(b.festival === 'held' ? (b.carol ? 'carol' : 'festival') : 'festivalCancelled');
  }
  if (b.decisions > a.decisions) out.push('decision');
  if (b.event !== undefined && b.event !== a.event) out.push('event');
  // Each tier's card has its own sting. Reaching a tier pays Renown too: the sting stands in for the small cue.
  if (b.tierCard !== undefined && b.tierCard !== a.tierCard) out.push('tierUp');
  else if (b.renown > a.renown) out.push('renown');
  return out;
}
