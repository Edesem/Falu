// Interface of the seasonal events (#456 owns the engine and the full event set; this is the part the card (#457) reads).
import { addLog, RESOURCES, type GameState, type Resource } from './state';

export interface EventOption {
  label: string;
  /** What the option costs now. */
  cost?: Partial<Record<Resource, number>>;
  /** Short line about what follows. */
  result: string;
}

export interface EventDef {
  id: string;
  title: string;
  icon: string;
  text: string;
  options: [EventOption, EventOption];
}

export const EVENTS: EventDef[] = [
  {
    id: 'pedlar',
    title: 'A pedlar at the gate',
    icon: '🎒',
    text: 'A pedlar with a heavy pack offers a handful of rare seed, if you can spare the coins.',
    options: [
      { label: 'Buy the seed', cost: { coins: 5 }, result: 'The fields promise more next year.' },
      { label: 'Wish them well', result: 'The pedlar tips their hat and walks on.' },
    ],
  },
];

export function eventDef(id: string): EventDef | undefined {
  return EVENTS.find((e) => e.id === id);
}

/** Why `option` of the pending event cannot be chosen, or null. */
export function optionProblem(state: GameState, option: number): string | null {
  const def = state.pendingEvent && eventDef(state.pendingEvent.id);
  if (!def) return 'Nothing is asking for an answer.';
  const opt = def.options[option];
  if (!opt) return 'There is no such answer.';
  const cost = opt.cost ?? {};
  for (const r of RESOURCES) {
    if ((cost[r] ?? 0) > state.resources[r]) return `Not enough ${r}.`;
  }
  return null;
}

/** Answers the pending event: pays the cost and tells the choice in the chronicle. */
export function answerEvent(state: GameState, option: number): string | null {
  const problem = optionProblem(state, option);
  if (problem) return problem;
  const def = eventDef(state.pendingEvent!.id)!;
  const opt = def.options[option];
  for (const r of RESOURCES) state.resources[r] -= opt.cost?.[r] ?? 0;
  addLog(state, `${def.title}: ${opt.label}. ${opt.result}`, true);
  state.pendingEvent = undefined;
  return null;
}
