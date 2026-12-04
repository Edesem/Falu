import { CULTURE_LABELS, JOB_LABELS } from './labels';
import { useGame } from './useGame';

/** A family asking to settle in the village's free house. */
export function Settlers() {
  const game = useGame();
  const c = game.state.settlers;
  if (!c) return null;
  return (
    <section className="panel decisions settlers" aria-label="A family asks to settle">
      <h2>A family asks to settle</h2>
      <div className="decision">
        <p>
          <span className="swatch" style={{ background: c.color }} /> <b>The {c.surname} family</b>
        </p>
        <p>
          {CULTURE_LABELS[c.culture]} · {c.trade.map((t) => JOB_LABELS[t]).join(' & ')} (skill +{Math.round(c.tradeSkill * 100)}%)
        </p>
        <small>
          {c.members.length} people: {c.members.map((m) => `${m.name} (${m.age})`).join(', ')}
        </small>
        <p>
          <button onClick={() => game.dispatch({ type: 'answerSettlers', accept: true })}>Welcome them</button>{' '}
          <button onClick={() => game.dispatch({ type: 'answerSettlers', accept: false })}>Turn them away</button>
        </p>
      </div>
    </section>
  );
}
