import { calendarOf } from '../sim/calendar';
import { festivalProblems, festivalScore, festivalWarnings } from '../sim/festival';
import { useGame } from './useGame';

export function FestivalPanel() {
  const game = useGame();
  const { state } = game;
  const { season, dayOfSeason } = calendarOf(state.day);
  const problems = festivalProblems(state);
  const score = festivalScore(state);
  const warnings = festivalWarnings(state);
  const daysLeft = season === 'summer' ? 31 - dayOfSeason : null;
  return (
    <section className="panel festival">
      <h2>Harvest festival</h2>
      <p className="muted">
        {daysLeft !== null ? `In ${daysLeft} days, at the end of summer.` : 'Held at the end of summer.'} 100+ brings a
        new family, 180+ two.
      </p>
      <label>
        Feast food{' '}
        <input
          type="number"
          aria-label="Feast food"
          min={0}
          step={10}
          value={state.festival.feast}
          onChange={(e) => game.dispatch({ type: 'setFeast', amount: Number(e.target.value) })}
          style={{ width: 70 }}
        />
      </label>
      <p>
        Expected score <b data-testid="festival-score">{score.total}</b>{' '}
        <small className="muted">
          (feast {Math.round(score.feast)} + music {score.music} + houses {score.houses})
        </small>
      </p>
      {problems.length > 0 && (
        <ul className="needs">
          {problems.map((p) => (
            <li key={p}>{p}</li>
          ))}
        </ul>
      )}
      {warnings.length > 0 && (
        <ul className="needs">
          {warnings.map((w) => (
            <li key={w}>{w}</li>
          ))}
        </ul>
      )}
    </section>
  );
}
