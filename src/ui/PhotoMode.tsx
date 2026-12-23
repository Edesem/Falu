import { useEffect, useSyncExternalStore } from 'react';
import { SEASONS, calendarOf, capitalise } from '../sim/calendar';
import { timeOfDay } from '../view/daylight';
import { graphics } from '../view/graphics';
import { takePhoto } from './photoCapture';
import { photoFileName } from './photoSettings';
import { useUi } from './uiState';
import { useGame } from './useGame';

function formatHour(h: number): string {
  const hh = Math.floor(h) % 24;
  const mm = Math.floor((h % 1) * 60);
  return `${String(hh).padStart(2, '0')}:${String(mm).padStart(2, '0')}`;
}

/** Controls for photo mode (P): season and time-of-day previews, depth of field, a 2x PNG, and the way out. View-only. */
export function PhotoMode() {
  const game = useGame();
  const { photo, setPhoto } = useUi();
  // Depth of field is a post-processing pass, which the view only runs with lighting effects on.
  const { effects } = useSyncExternalStore(graphics.subscribe, () => graphics.settings);
  // A season summary, festival, market or event card pauses the game; leave so the card shows instead of an unexplained pause.
  useEffect(() => {
    if (photo && document.querySelector('.modal-backdrop')) setPhoto(null);
  });
  if (!photo) return null;
  const liveHour = timeOfDay(game.state.day, game.dayFraction) * 24;
  const season = photo.season ?? calendarOf(game.state.day).season;
  return (
    <div className="photo-panel panel" role="dialog" aria-label="Photo mode">
      <h2>Photo mode</h2>
      <div className="photo-row" role="group" aria-label="Season">
        {SEASONS.map((s) => (
          <button key={s} aria-pressed={photo.season === s} className={season === s ? 'on' : ''} onClick={() => setPhoto({ ...photo, season: photo.season === s ? null : s })}>
            {capitalise(s)}
          </button>
        ))}
      </div>
      <label className="photo-row">
        Time of day
        <input type="range" min={0} max={24} step={0.25} value={photo.hour ?? liveHour} aria-label="Time of day" onChange={(e) => setPhoto({ ...photo, hour: Number(e.target.value) })} />
        <span>{formatHour(photo.hour ?? liveHour)}</span>
      </label>
      <label className="photo-row">
        <input type="checkbox" checked={effects && photo.dof} disabled={!effects} aria-label="Depth of field" onChange={(e) => setPhoto({ ...photo, dof: e.target.checked })} />
        Depth of field
      </label>
      {!effects && <p className="hint">Depth of field needs Lighting effects, which are off in Settings.</p>}
      <div className="photo-row">
        <button onClick={() => takePhoto(photoFileName(game.state.villageName, game.state.day))}>Save PNG</button>
        <button onClick={() => setPhoto(null)}>Exit (Esc)</button>
      </div>
      <p className="hint">Drag to look around, wheel to zoom. Nothing here changes the village.</p>
    </div>
  );
}
