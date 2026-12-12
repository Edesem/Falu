import { fullName } from '../sim/names';
import { JOB_LABELS } from './labels';
import { useGame } from './useGame';

export function Decisions() {
  const game = useGame();
  const { state } = game;
  if (state.decisions.length === 0) return null;
  return (
    <section className="panel decisions">
      <h2>To decide</h2>
      {state.decisions.map((d) => {
        const v = state.villagers.find((x) => x.id === d.villagerId);
        if (!v) return null;
        return (
          <div key={d.id} className="decision">
            <p>
              {fullName(state, v)} wants to become a {JOB_LABELS[d.wish].toLowerCase()}.
            </p>
            <button onClick={() => game.dispatch({ type: 'resolveDecision', decisionId: d.id, accept: true, dayFraction: game.dayFraction })}>Let them</button>{' '}
            <button onClick={() => game.dispatch({ type: 'resolveDecision', decisionId: d.id, accept: false, dayFraction: game.dayFraction })}>
              Ask them to stay
            </button>
          </div>
        );
      })}
    </section>
  );
}
