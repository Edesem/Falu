import { eventById, optionProblem } from '../sim/events';
import { RESOURCES } from '../sim/state';
import { fmt } from './labels';
import { optionOutcomes } from './optionOutcomes';
import { useGame } from './useGame';

/** The seasonal event waiting for an answer: two options, each with its cost and what it will do. Answering carries on a game that was running. */
export function EventCard() {
  const game = useGame();
  const { state } = game;
  const def = state.events.pending && eventById(state.events.pending.id);
  if (!def) return null;
  // A place's card opens in the middle of the day, after any market or festival window of that day has been closed.
  const visit = state.events.pending?.placeId !== undefined;
  const visitor = state.villagers.find((v) => v.id === state.events.pending?.villagerId);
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
          const problem = optionProblem(state, opt);
          return (
            <button
              key={i}
              className="choice"
              autoFocus={i === 0 && !problem}
              disabled={problem !== null}
              title={problem ?? undefined}
              onClick={() => {
                if (game.dispatch({ type: 'answerEvent', option: i as 0 | 1 }) === null && (visit || !game.awaitingPlayer())) game.resumeAfterCard();
              }}
            >
              <span className="choice-name">{opt.label}</span>
              {cost && <span className="choice-price">Costs {cost}</span>}
              {(opt.needs || !cost) && problem ? (
                // A shut choice that needs something, or someone to send, says why, in place of what it would have done.
                <span className="choice-outcome">{problem}</span>
              ) : (
                optionOutcomes(state, opt, visitor).map((line) => (
                  <span key={line} className="choice-outcome">
                    {line}
                  </span>
                ))
              )}
            </button>
          );
        })}
      </div>
    </div>
  );
}
