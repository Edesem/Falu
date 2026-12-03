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

export function TopBar() {
  const game = useGame();
  const { state } = game;
  const delta = dailyDelta(state);
  return (
    <header className="topbar">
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
      <span className="resources">
        {RESOURCES.map((r) => (
          <span key={r} className="resource" data-testid={`res-${r}`}>
            {RESOURCE_LABELS[r]} <b>{fmt(state.resources[r])}</b>{' '}
            <small className={delta[r] < 0 ? 'neg' : 'pos'}>{fmtDelta(delta[r])}</small>
          </span>
        ))}
      </span>
    </header>
  );
}
