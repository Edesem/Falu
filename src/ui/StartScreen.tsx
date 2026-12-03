import { useState } from 'react';
import { useGame } from './useGame';

export function StartScreen({ onDone, canLoad = false }: { onDone: () => void; canLoad?: boolean }) {
  const game = useGame();
  const [name, setName] = useState('Újfalu');
  return (
    <div className="modal-backdrop start">
      <form
        className="modal"
        role="dialog"
        aria-label="New village"
        onSubmit={(e) => {
          e.preventDefault();
          game.newGame(name.trim() || 'Újfalu');
          onDone();
        }}
      >
        <h2>Falu</h2>
        <p>
          Four families have settled by a street in the Transylvanian hills. Help them through two years: assign work,
          prepare for winter, and put on a harvest festival worth remembering.
        </p>
        <label>
          Village name{' '}
          <input aria-label="Village name" value={name} onChange={(e) => setName(e.target.value)} maxLength={30} autoFocus />
        </label>
        <p>
          <button type="submit">Found the village</button>{' '}
          {canLoad && (
            <button
              type="button"
              onClick={() => {
                if (game.load()) onDone();
              }}
            >
              Continue saved game
            </button>
          )}
        </p>
        <p className="muted">
          Space pauses, 1 normal speed, 2 fast. WASD, arrow keys or left-drag to move around, right-drag to rotate the view, scroll to zoom.
        </p>
      </form>
    </div>
  );
}
