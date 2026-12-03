import { formatDate } from '../sim/calendar';
import { RESOURCES } from '../sim/state';
import type { Speed } from '../sim/store';
import { dailyDelta } from '../sim/tick';
import { fmt, fmtDelta, RESOURCE_LABELS } from './labels';
import { useGame } from './useGame';

const SPEEDS: { speed: Speed; label: string; icon: string }[] = [
  { speed: 'paused', label: 'Pause', icon: '⏸' },
  { speed: 'normal', label: 'Normal', icon: '▶' },
  { speed: 'fast', label: 'Fast', icon: '⏩' },
];

export function TopBar({ onNewGame }: { onNewGame?: () => void } = {}) {
  const game = useGame();
  const { state } = game;
  const delta = dailyDelta(state);
  return (
    <header className="topbar">
      <span className="village-name" title={state.location}>
        <b>{state.villageName}</b>
      </span>
      <strong className="date">{formatDate(state.day)}</strong>
      <span className="speeds">
        {SPEEDS.map((s) => (
          <button
            key={s.speed}
            aria-label={s.label}
            aria-pressed={game.speed === s.speed}
            onClick={() => game.setSpeed(s.speed)}
          >
            {s.icon}
          </button>
        ))}
      </span>
      <label className="cozy" title="Shortages only slow things down; nobody leaves">
        <input
          type="checkbox"
          aria-label="Cozy"
          checked={state.settings.cozy}
          onChange={(e) => game.dispatch({ type: 'setCozy', cozy: e.target.checked })}
        />{' '}
        Cozy
      </label>
      <span className="resources">
        {RESOURCES.map((r) => (
          <span key={r} className="resource" data-testid={`res-${r}`}>
            {RESOURCE_LABELS[r]} <b>{fmt(state.resources[r])}</b>{' '}
            <small className={delta[r] < 0 ? 'neg' : 'pos'}>{fmtDelta(delta[r])}</small>
          </span>
        ))}
      </span>
      {onNewGame && (
        <span className="files">
          <button onClick={() => game.save()}>Save</button>
          <button onClick={() => game.load()}>Load</button>
          <button onClick={onNewGame}>New</button>
        </span>
      )}
    </header>
  );
}
