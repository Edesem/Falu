import { useEffect, useRef, type KeyboardEvent } from 'react';
import { eventById, optionProblem } from '../sim/events';
import { RESOURCES } from '../sim/state';
import { fmt } from './labels';
import { optionOutcomes } from './optionOutcomes';
import { useGame } from './useGame';

/** The seasonal event waiting for an answer: two options, each with its cost and what it will do. Answering carries the game on. */
export function EventCard() {
  const game = useGame();
  const { state } = game;
  const def = state.events.pending && eventById(state.events.pending.id);
  const box = useRef<HTMLDivElement>(null);
  const choices = () => [...box.current!.querySelectorAll<HTMLButtonElement>('button:not(:disabled)')];
  // Each card takes the keyboard as it opens, one that follows another too.
  const card = def && `${def.id}:${state.events.pending!.day}`;
  useEffect(() => {
    if (card) (choices()[0] ?? box.current!).focus();
  }, [card]);
  if (!def) return null;
  // The card has the keyboard: the game behind it hears nothing, though the dev menu's key still works.
  const onKeyDown = (e: KeyboardEvent) => {
    if (e.key !== '`' && e.code !== 'Backquote') e.stopPropagation();
    // Space is the play key: pressed as a card comes up, it must not choose for the player. Enter chooses.
    if (e.key === ' ') e.preventDefault();
    if (e.key !== 'Tab') return;
    const stops = choices();
    const edge = e.shiftKey ? stops[0] : stops[stops.length - 1];
    if (stops.length === 0 || e.target === edge || e.target === box.current) {
      e.preventDefault();
      stops[e.shiftKey ? stops.length - 1 : 0]?.focus();
    }
  };
  // A place's card opens in the middle of the day, after any market or festival window of that day has been closed.
  const visit = state.events.pending?.placeId !== undefined;
  const visitor = state.villagers.find((v) => v.id === state.events.pending?.villagerId);
  return (
    // A press on the backdrop would drop the focus, and with it the card's hold on the keyboard.
    <div className="modal-backdrop" onMouseDown={(e) => e.target === e.currentTarget && e.preventDefault()}>
      <div className="modal event-card" role="dialog" aria-modal="true" aria-label={def.title} data-testid="event-card" tabIndex={-1} ref={box} onKeyDown={onKeyDown}>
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
              disabled={problem !== null}
              title={problem ?? undefined}
              onClick={() => {
                if (game.dispatch({ type: 'answerEvent', option: i as 0 | 1 }) === null && (visit || !game.awaitingPlayer())) game.resume();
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
        <p className="muted">Time stands still until you choose.</p>
      </div>
    </div>
  );
}
