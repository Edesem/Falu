import { ordinal } from '../sim/prize';
import { contestName } from '../sim/regionalFair';
import { useGame } from './useGame';

/** The morning after the regional fair: how each of our entries did. It waits for any other card to be read. */
export function FairResult() {
  const game = useGame();
  const { state } = game;
  const card = state.regional?.card;
  if (!card || state.summary || state.festival.result) return null;
  const name = (i: number) => state.neighbours[i].name.replace(/^The /, 'the ');
  return (
    <div className="modal-backdrop">
      <div className="modal fair-result" role="dialog" aria-label="The regional fair">
        <h2>The regional fair</h2>
        <p>Held at {name(card.host)}.</p>
        <ul>
          {card.results.map((r) => (
            <li key={r.contest}>
              <b>The {contestName(r.contest)}:</b>{' '}
              {r.place === 1 ? `we won, with ${r.score}.` : `we came ${ordinal(r.place)} of ${r.of} with ${r.score}; ${name(r.winner)} won with ${r.winnerScore}.`}
            </li>
          ))}
        </ul>
        <button
          autoFocus
          onClick={() => {
            game.dispatch({ type: 'dismissFair' });
            if (!game.awaitingPlayer()) game.resume();
          }}
        >
          Close
        </button>
      </div>
    </div>
  );
}
