import { calendarOf } from '../sim/calendar';
import { festivalChoices, festivalProblems, festivalScore, festivalWarnings } from '../sim/festival';
import { useGame } from './useGame';

export function FestivalPanel() {
  const game = useGame();
  const { state } = game;
  const { season, dayOfSeason } = calendarOf(state.day);
  const problems = festivalProblems(state);
  const score = festivalScore(state);
  const warnings = festivalWarnings(state);
  const nextId = state.festival.next?.id;
  const choices = nextId ? festivalChoices(nextId) : [];
  const made = (nextId && state.festival.prepared?.[nextId]) || [];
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
          (feast {Math.round(score.feast)} + music {score.music} + houses {score.houses}
          {score.decor > 0 ? ` + decorations ${score.decor}` : ''})
        </small>
      </p>
      {choices.length > 0 && (
        <div className="festival-choices">
          <h3>Get ready</h3>
          {choices.map((c) =>
            made.includes(c.id) ? (
              <button key={c.id} onClick={() => game.dispatch({ type: 'unprepareFestival', festival: nextId!, choice: c.id })}>
                Undo: {c.label}
              </button>
            ) : (
              <button
                key={c.id}
                disabled={Object.entries(c.cost).some(([r, n]) => state.resources[r as keyof typeof state.resources] < (n ?? 0))}
                onClick={() => game.dispatch({ type: 'prepareFestival', festival: nextId!, choice: c.id })}
              >
                {c.label} (+{c.points} {c.part})
              </button>
            ),
          )}
        </div>
      )}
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
