import { useState, useSyncExternalStore } from 'react';
import { graphics } from '../view/graphics';
import { useAudio } from './audio';
import { RESOLUTION_LABEL, RESOLUTION_NEXT } from './graphicsLabels';
import { useGame } from './useGame';

type Screen = 'main' | 'new' | 'settings';

const DEFAULT_NAME = 'Újfalu';

/** The title screen: shown before any village exists, with nothing of the world behind it. */
export function MainMenu({ canContinue, onStart }: { canContinue: boolean; onStart: () => void }) {
  const [screen, setScreen] = useState<Screen>('main');
  return (
    <div className="main-menu">
      <div className="main-menu-card">
        <h1>Falu</h1>
        <p className="tagline">A village in the Transylvanian hills, 1800</p>
        {screen === 'main' && <Main canContinue={canContinue} onStart={onStart} go={setScreen} />}
        {screen === 'new' && <NewGame onStart={onStart} back={() => setScreen('main')} />}
        {screen === 'settings' && <Settings back={() => setScreen('main')} />}
      </div>
    </div>
  );
}

function Main({ canContinue, onStart, go }: { canContinue: boolean; onStart: () => void; go: (s: Screen) => void }) {
  const game = useGame();
  const [problem, setProblem] = useState<string | null>(null);
  const resume = () => {
    let loaded: boolean;
    try {
      loaded = game.load();
    } catch {
      loaded = false; // a corrupt or unsupported save
    }
    if (loaded) onStart();
    else setProblem('The saved game could not be loaded.');
  };
  return (
    <nav className="menu-buttons" aria-label="Main menu">
      <button disabled={!canContinue} onClick={resume}>Continue</button>
      <button onClick={() => go('new')}>New Game</button>
      <button onClick={() => go('settings')}>Settings</button>
      {problem && <p role="alert" className="notice">{problem}</p>}
    </nav>
  );
}

function NewGame({ onStart, back }: { onStart: () => void; back: () => void }) {
  const game = useGame();
  const [name, setName] = useState(DEFAULT_NAME);
  return (
    <form
      className="menu-buttons"
      aria-label="New village"
      onSubmit={(e) => {
        e.preventDefault();
        game.newGame(name.trim() || DEFAULT_NAME);
        onStart();
      }}
    >
      <label>
        Village name
        <input aria-label="Village name" value={name} onChange={(e) => setName(e.target.value)} maxLength={30} autoFocus />
      </label>
      <p className="muted">
        Four families settle by a street in the hills. Guide them through two years: assign work, prepare for winter,
        and put on a harvest festival worth remembering.
      </p>
      <p className="muted">Space pauses. WASD, arrow keys or left-drag to move, right-drag to rotate, scroll to zoom.</p>
      <button type="submit">Found the village</button>
      <button type="button" onClick={back}>Back</button>
    </form>
  );
}

function Settings({ back }: { back: () => void }) {
  const sound = useAudio();
  const fx = useSyncExternalStore(graphics.subscribe, () => graphics.settings);
  return (
    <div className="menu-buttons">
      {sound && (
        <>
          <button aria-label="Music" aria-pressed={sound.settings.music} onClick={() => sound.change({ ...sound.settings, music: !sound.settings.music })}>
            ♫ Music
          </button>
          <button aria-label="Sound effects" aria-pressed={sound.settings.sfx} onClick={() => sound.change({ ...sound.settings, sfx: !sound.settings.sfx })}>
            🔔 Sound effects
          </button>
        </>
      )}
      <button aria-label="Lighting effects" aria-pressed={fx.effects} title="Bloom, sun haze and colour grading. Turn off on slower machines." onClick={() => graphics.set({ ...fx, effects: !fx.effects })}>
        ☀ Lighting effects
      </button>
      <button aria-label="Resolution" title="Auto lowers sharpness when the frame rate drops; Sharp renders at full screen resolution; Fast renders at standard resolution for slower machines." onClick={() => graphics.set({ ...fx, resolution: RESOLUTION_NEXT[fx.resolution] })}>
        ▦ Resolution: {RESOLUTION_LABEL[fx.resolution]}
      </button>
      <button onClick={back}>Back</button>
    </div>
  );
}
