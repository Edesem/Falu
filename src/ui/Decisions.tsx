import { fullName } from '../sim/names';
import { JOB_LABELS } from './labels';
import { MinimizeButton, MinimizedBar, useMinimized } from './Minimized';
import { useGame } from './useGame';

export function Decisions() {
  const game = useGame();
  const { state } = game;
  // Stays shrunk while every choice was already there; a new one opens the list again.
  const [minimized, setMinimized] = useMinimized('decisions', state.decisions.map((d) => d.id).join(' '), (was, now) => {
    const seen = was.split(' ');
    return now.split(' ').every((id) => seen.includes(id));
  });
  if (state.decisions.length === 0) return null;
  if (minimized) {
    return (
      <MinimizedBar label="choices" className="alert-min" onClick={() => setMinimized(false)}>
        To decide ({state.decisions.length})
      </MinimizedBar>
    );
  }
  return (
    <section className="panel decisions">
      <h2>To decide</h2>
      <MinimizeButton label="choices" onClick={() => setMinimized(true)} />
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
