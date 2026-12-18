import { eventById, type EventOption } from '../sim/events';
import { RESOURCES, type GameState } from '../sim/state';
import { fmt } from './labels';
import { useGame } from './useGame';

/** Why the village cannot pay for this option, or null. */
function shortfall(state: GameState, opt: EventOption): string | null {
  const r = RESOURCES.find((x) => (opt.cost?.[x] ?? 0) > state.resources[x]);
  return r ? `Not enough ${r}` : null;
}

/** The seasonal event waiting for an answer: two options, each with its cost. Answering carries the game on. */
export function EventCard() {
  const game = useGame();
  const { state } = game;
  const def = state.events.pending && eventById(state.events.pending.id);
  if (!def) return null;
  return (
    <div className="modal-backdrop">
      <div className="modal event-card" role="dialog" aria-label={def.title} data-testid="event-card">
        <h2>
          {def.title}
        </h2>
        <p className="story">{def.text}</p>
        {def.options.map((opt, i) => {
          const cost = RESOURCES.filter((r) => (opt.cost?.[r] ?? 0) > 0)
            .map((r) => `${fmt(opt.cost![r]!)} ${r}`)
            .join(', ');
          const problem = shortfall(state, opt);
          return (
            <p key={i}>
              <button
                autoFocus={i === 0 && !problem}
                disabled={problem !== null}
                title={problem ?? undefined}
                onClick={() => {
                  if (game.dispatch({ type: 'answerEvent', option: i as 0 | 1 }) === null && !game.awaitingPlayer()) game.resume();
                }}
              >
                {opt.label}
                {cost && ` (${cost})`}
              </button>
            </p>
          );
        })}
      </div>
    </div>
  );
}
