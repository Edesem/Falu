import { capitalise } from '../sim/calendar';
import { fmt } from './labels';
import { useGame } from './useGame';

export function SeasonSummary() {
  const game = useGame();
  const s = game.state.summary;
  if (!s || game.state.festival.result) return null;
  const change = s.peopleChange === 0 ? 'no change' : s.peopleChange > 0 ? `+${s.peopleChange}` : `${s.peopleChange}`;
  return (
    <div className="modal-backdrop">
      <div className="modal" role="dialog" aria-label="Season summary">
        <h2>
          {capitalise(s.season)}, Year {s.year}
        </h2>
        <p>
          Food <b>{fmt(s.food)}</b> · Wood <b>{fmt(s.wood)}</b> · Stone <b>{fmt(s.stone)}</b> · People <b>{s.people}</b> ({change})
        </p>
        <p className="story">{s.story}</p>
        <p>{s.next}</p>
        {s.forest && <p>{s.forest}</p>}
        {s.fono && <p>{s.fono}</p>}
        {s.prize && <p>{s.prize}</p>}
        {s.neighbours && <p>{s.neighbours}</p>}
        <button
          autoFocus
          onClick={() => {
            game.dispatch({ type: 'dismissSummary' });
            game.resume();
          }}
        >
          Continue
        </button>
      </div>
    </div>
  );
}
