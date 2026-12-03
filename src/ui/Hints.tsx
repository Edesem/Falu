import { useState } from 'react';
import { hints } from '../sim/hints';
import { useGame } from './useGame';

export function Hints() {
  const { state } = useGame();
  const [hidden, setHidden] = useState(false);
  const list = hints(state);
  if (hidden || list.length === 0) return null;
  return (
    <aside className="hints" aria-label="Hints">
      <ul>
        {list.map((h) => (
          <li key={h}>💡 {h}</li>
        ))}
      </ul>
      <button className="small" aria-label="Hide hints" onClick={() => setHidden(true)}>
        ✕
      </button>
    </aside>
  );
}
