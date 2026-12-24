import { ordinal } from '../sim/prize';
import { contestName, hostName } from '../sim/regionalFair';
import { useGame } from './useGame';

/** The morning after the regional fair: how each of our entries did. It waits for any other card to be read. */
export function FairResult() {
  const game = useGame();
  const { state } = game;
  const card = state.regional?.card;
  if (!card || state.summary || state.festival.result) return null;
  const name = (who: number | 'you') => hostName(state, who);
  return (
    <div className="modal-backdrop">
      <div className="modal fair-result" role="dialog" aria-label="The regional fair">
        <h2>The regional fair</h2>
        <p>Held {card.host === 'you' ? 'in' : 'at'} {name(card.host)}.</p>
        <ul>
          {card.results.map((r) => (
            <li key={r.contest}>
              <b>The {contestName(r.contest)}:</b>{' '}
              {r.place === 1 ? `we won, with ${r.score}.` : `we came ${ordinal(r.place)} of ${r.of} with ${r.score}; ${name(r.winner)} won with ${r.winnerScore}.`}
            </li>
          ))}
        </ul>
        {card.standings && (
          <>
            <h3>The region's strongest</h3>
            <ol data-testid="standings">
              {card.standings.map((s) => (
                <li key={s.who}>
                  {s.who === 'you' ? `${state.villageName} (you)` : state.neighbours[s.who].name}: {s.score}
                </li>
              ))}
            </ol>
          </>
        )}
        {card.standings && state.regional?.rights !== undefined && (
          <p>{state.regional.rights === 'you' ? 'Our village holds' : `${state.neighbours[state.regional.rights].name} holds`} the market rights, and hosts the next fair.</p>
        )}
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
