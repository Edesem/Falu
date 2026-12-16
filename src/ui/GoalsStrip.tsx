import { ambitionProgress, availableAmbitions, goalProgress } from '../sim/goals';
import type { Goal } from '../sim/state';
import { goalFocus } from './goalFocus';
import { useUi } from './uiState';
import { useGame } from './useGame';

const ICONS: Record<Goal['kind'], string> = { stockpile: '📦', build: '🔨', people: '👪', festival: '🎉', land: '🌲' };

/** The village's current goals at the left edge: icon, text, progress. Clicking one takes the camera to its work. */
export function GoalsStrip() {
  const game = useGame();
  const { goalsOpen, setGoalsOpen, focusOn } = useUi();
  const s = game.state;
  const goals = s.goals.active;
  const pinned = availableAmbitions(s).find((a) => a.id === s.goals.ambitions.pinned);
  const count = goals.length + (pinned ? 1 : 0);
  if (count === 0) return null;
  const toggle = (
    <button className="small goals-toggle" aria-expanded={goalsOpen} aria-label={goalsOpen ? 'Collapse goals' : 'Expand goals'} onClick={() => setGoalsOpen(!goalsOpen)}>
      {goalsOpen ? '–' : `🎯 ${count}`}
    </button>
  );
  return (
    <aside className={`goals-strip${goalsOpen ? '' : ' collapsed'}`} aria-label="Goals" data-testid="goals-strip">
      <header>
        {goalsOpen && <h2>Goals</h2>}
        {toggle}
      </header>
      {goalsOpen && (
        <ul>
          {goals.map((g) => {
            const { have: raw, need } = goalProgress(s, g);
            const have = Math.floor(Math.min(raw, need));
            const at = goalFocus(s, g);
            const left = !s.settings.cozy && g.endsOn !== undefined ? g.endsOn - s.day : undefined;
            const body = (
              <>
                <span aria-hidden>{ICONS[g.kind]}</span>
                <span className="goal-text">{g.text}</span>
                <span className="goal-count">
                  {have} / {need} · +{g.reward} ⭐
                  {left !== undefined && left > 0 ? ` · ${left} ${left === 1 ? 'day' : 'days'} left` : ''}
                </span>
                <span className="goal-bar" role="progressbar" aria-label={g.text} aria-valuemin={0} aria-valuemax={need} aria-valuenow={have}>
                  <span style={{ width: `${need > 0 ? Math.round((have / need) * 100) : 0}%` }} />
                </span>
              </>
            );
            return (
              <li key={g.id} data-testid={`goal-${g.id}`}>
                {at ? (
                  <button className="goal" aria-label={`${g.text}: ${have} of ${need}. Show on map`} onClick={() => focusOn(at.x, at.y)}>
                    {body}
                  </button>
                ) : (
                  <div className="goal">{body}</div>
                )}
              </li>
            );
          })}
          {pinned &&
            (() => {
              const { have, need } = ambitionProgress(s, pinned.id);
              const pct = need > 0 ? Math.round((Math.floor(have) / need) * 100) : 0;
              return (
                <li key={pinned.id} data-testid={`goal-ambition-${pinned.id}`}>
                  <div className="goal ambition">
                    <span aria-hidden>📌</span>
                    <span className="goal-text">{pinned.text}</span>
                    <span className="goal-count">
                      {pct}% · +{pinned.reward} ⭐
                    </span>
                    <span className="goal-bar" role="progressbar" aria-label={pinned.text} aria-valuemin={0} aria-valuemax={100} aria-valuenow={pct}>
                      <span style={{ width: `${pct}%` }} />
                    </span>
                  </div>
                </li>
              );
            })()}
        </ul>
      )}
    </aside>
  );
}
