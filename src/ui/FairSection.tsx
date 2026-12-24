import balance from '../sim/balance.json';
import type { Command } from '../sim/commands';
import { contestName, contests, DANCE, entryProblem, fairInfo, hostName } from '../sim/regionalFair';
import { stockOf, visibleProducts } from '../sim/workshops';
import { useGame } from './useGame';
import { useUi } from './uiState';

/** This year's regional fair, in the Region panel: where, when, and the contests to enter. */
export function FairSection() {
  const game = useGame();
  const { state } = game;
  const { notify } = useUi();
  const fair = fairInfo(state);
  if (!fair) return null;
  const host = hostName(state, fair.host);
  const entries = state.regional?.entries ?? [];
  // Only what the village makes or holds, so the list is not one refusal after another.
  const made = visibleProducts(state);
  const listed = contests().filter((c) => c === DANCE || made.includes(c) || stockOf(state, c) >= balance.regional.fair.sample || entries.includes(c));
  const run = (cmd: Command) => notify(game.dispatch(cmd));
  return (
    <div className="region-fair" data-testid="fair">
      <h3>Regional fair</h3>
      <p>
        {fair.host === 'you' ? 'In' : 'At'} {host} {fair.daysLeft === 0 ? 'today' : `in ${fair.daysLeft} ${fair.daysLeft === 1 ? 'day' : 'days'}`}. Enter up to {balance.regional.fair.maxEntries} contests in summer; losing costs nothing.
      </p>
      {listed.map((contest) => {
        const entered = entries.includes(contest);
        const problem = entered ? null : entryProblem(state, contest);
        return (
          <div key={contest} className="region-ask">
            <button className="small" disabled={!!problem} onClick={() => run({ type: entered ? 'withdrawFair' : 'enterFair', contest })}>
              {entered ? 'Withdraw' : 'Enter'} the {contestName(contest)}
            </button>
            {problem && <span className="muted">{problem}</span>}
          </div>
        );
      })}
    </div>
  );
}
