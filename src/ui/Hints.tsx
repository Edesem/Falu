import { useState } from 'react';
import { hints } from '../sim/hints';
import { MinimizeButton, MinimizedBar, useMinimized } from './Minimized';
import { Icon } from './icons';
import { useGame } from './useGame';

export function Hints() {
  const { state } = useGame();
  const [hidden, setHidden] = useState(false);
  const [minimized, setMinimized] = useMinimized('hints');
  const list = hints(state);
  if (hidden || list.length === 0) return null;
  if (minimized) {
    return (
      <MinimizedBar label="instructions" className="hints-min" onClick={() => setMinimized(false)}>
        Instructions ({list.length})
      </MinimizedBar>
    );
  }
  return (
    <aside className="hints" aria-label="Hints">
      <ul>
        {list.map((h) => (
          <li key={h}>{h}</li>
        ))}
      </ul>
      <span className="hints-buttons">
        <MinimizeButton label="instructions" onClick={() => setMinimized(true)} />
        <button className="small" aria-label="Hide hints" title="Close hints" onClick={() => setHidden(true)}>
          <Icon name="close" />
        </button>
      </span>
    </aside>
  );
}
