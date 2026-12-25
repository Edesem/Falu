import { styleOf } from '../sim/regionalStyles';
import { storageCap } from '../sim/building';
import { FieldFood } from './FieldFood';
import { peopleLabel, TRADE_LABELS } from './labels';
import { MinimizeButton, MinimizedBar, useMinimized } from './Minimized';
import { useGame } from './useGame';

/** A family asking to settle in the village's free house. */
export function Settlers() {
  const game = useGame();
  const c = game.state.settlers;
  const [minimized, setMinimized] = useMinimized('settlers', c ? [c.surname, ...c.members.map((m) => m.name)].join(' ') : '');
  if (!c) return null;
  const courted = game.state.regional?.courted?.surname === c.surname ? game.state.regional.courted : undefined;
  const days = courted ? courted.until - game.state.day : 0;
  const left = `${days} ${days === 1 ? 'day' : 'days'}`;
  if (minimized) {
    return (
      <MinimizedBar label="the family" className="alert-min" onClick={() => setMinimized(false)}>
        The {c.surname} family asks to settle{courted && ` · ${left} to answer`}
      </MinimizedBar>
    );
  }
  return (
    <section className="panel decisions settlers" aria-label="A family asks to settle">
      <h2>A family asks to settle</h2>
      <MinimizeButton label="the family" onClick={() => setMinimized(true)} />
      <div className="decision">
        <p>
          <span className="swatch" style={{ background: c.color }} /> <b>The {c.surname} family</b>
        </p>
        <p>
          {peopleLabel(c.culture, styleOf(game.state, c), c.from)} · {c.trade.map((t) => TRADE_LABELS[t]).join(' & ')} (skill +{Math.round(c.tradeSkill * 100)}%)
        </p>
        <small>
          {c.members.length} people: {c.members.map((m) => `${m.name} (${m.age})`).join(', ')}
        </small>
        <div>
          <FieldFood culture={c.culture} room={storageCap(game.state) - game.state.resources.food} />
        </div>
        {courted && (
          <p>
            <b>
              {game.state.neighbours[courted.neighbour].name} has invited them too. Answer within {left}, or they go there.
            </b>
          </p>
        )}
        <p>
          <button onClick={() => game.dispatch({ type: 'answerSettlers', accept: true })}>Welcome them</button>{' '}
          <button onClick={() => game.dispatch({ type: 'answerSettlers', accept: false })}>Turn them away</button>
        </p>
      </div>
    </section>
  );
}
