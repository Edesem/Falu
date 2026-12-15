import { useId, useState, useSyncExternalStore, type KeyboardEvent } from 'react';
import { graphics } from '../view/graphics';
import { useAudio } from './audio';
import { GRASS_LABEL, GRASS_NEXT, RESOLUTION_LABEL, RESOLUTION_NEXT } from './graphicsLabels';
import { REGIONS, type CreeksChoice, type LakeChoice, type MapSize, type NewGameOptions, type RiversChoice, type TerrainChoice, type WoodsChoice } from '../sim/newGame';
import type { Culture } from '../sim/state';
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

/** A typed seed: a number as it is, any other text hashed to one; empty means a fresh random map. */
export function seedFromText(text: string): number | undefined {
  const t = text.trim();
  if (!t) return undefined;
  if (/^\d{1,9}$/.test(t)) return Number(t);
  let h = 2166136261;
  for (const c of t) h = Math.imul(h ^ c.charCodeAt(0), 16777619);
  return Math.abs(h) % 1e9;
}

/** Keys that move the choice in a radio group, as a step from the current one or to an end. */
const RADIO_KEYS: Record<string, (i: number, n: number) => number> = {
  ArrowRight: (i, n) => (i + 1) % n,
  ArrowDown: (i, n) => (i + 1) % n,
  ArrowLeft: (i, n) => (i - 1 + n) % n,
  ArrowUp: (i, n) => (i - 1 + n) % n,
  Home: () => 0,
  End: (_i, n) => n - 1,
};

/**
 * One setting shown as a row of buttons, one per choice, instead of a dropdown. It is a radio group:
 * one tab stop (the chosen button) and the arrow keys move the choice.
 */
function ChoiceGroup<T extends string>({ label, value, options, onChange }: {
  label: string;
  value: T;
  options: { value: T; label: string }[];
  onChange: (v: T) => void;
}) {
  const id = useId();
  const onKeyDown = (e: KeyboardEvent<HTMLButtonElement>, i: number) => {
    const step = RADIO_KEYS[e.key];
    if (!step) return;
    e.preventDefault();
    const next = step(i, options.length);
    onChange(options[next].value);
    (e.currentTarget.parentElement?.children[next] as HTMLElement | undefined)?.focus();
  };
  return (
    <div className="choice-field">
      <span id={id} className="choice-label">{label}</span>
      <div className="choice-group" role="radiogroup" aria-labelledby={id}>
        {options.map((o, i) => (
          <button
            key={o.value}
            type="button"
            role="radio"
            aria-checked={o.value === value}
            tabIndex={o.value === value ? 0 : -1}
            onClick={() => onChange(o.value)}
            onKeyDown={(e) => onKeyDown(e, i)}
          >
            {o.label}
          </button>
        ))}
      </div>
    </div>
  );
}

function NewGame({ onStart, back }: { onStart: () => void; back: () => void }) {
  const game = useGame();
  const [name, setName] = useState(DEFAULT_NAME);
  const [culture, setCulture] = useState('random');
  const [region, setRegion] = useState('random');
  const [terrain, setTerrain] = useState<TerrainChoice | 'random'>('random');
  const [woods, setWoods] = useState<WoodsChoice | 'random'>('random');
  const [lake, setLake] = useState<LakeChoice | 'random'>('random');
  const [rivers, setRivers] = useState<RiversChoice | 'random'>('random');
  const [creeks, setCreeks] = useState<CreeksChoice | 'random'>('random');
  const [mapSize, setMapSize] = useState<MapSize>('small');
  const [cozy, setCozy] = useState(false);
  const [seedText, setSeedText] = useState('');
  return (
    <form
      className="menu-buttons"
      aria-label="New village"
      onSubmit={(e) => {
        e.preventDefault();
        const options: NewGameOptions = { cozy, mapSize };
        if (culture !== 'random') options.culture = culture as Culture;
        if (region !== 'random') options.region = Number(region);
        if (terrain !== 'random') options.terrain = terrain;
        if (woods !== 'random') options.woods = woods;
        if (lake !== 'random') options.lake = lake;
        if (rivers !== 'random') options.rivers = rivers;
        if (creeks !== 'random') options.creeks = creeks;
        game.newGame(name.trim() || DEFAULT_NAME, seedFromText(seedText), options);
        onStart();
      }}
    >
      <label>
        Village name
        <input aria-label="Village name" value={name} onChange={(e) => setName(e.target.value)} maxLength={30} autoFocus />
      </label>
      <ChoiceGroup
        label="Founding family"
        value={culture}
        onChange={setCulture}
        options={[
          { value: 'random', label: 'Random' },
          { value: 'hungarian', label: 'Hungarian' },
          { value: 'romanian', label: 'Romanian' },
          { value: 'roma', label: 'Roma' },
          { value: 'saxon', label: 'Saxon' },
        ]}
      />
      <ChoiceGroup
        label="Location"
        value={region}
        onChange={setRegion}
        options={[{ value: 'random', label: 'Random' }, ...REGIONS.map((r, i) => ({ value: String(i), label: r }))]}
      />
      <details className="advanced">
        <summary>Advanced</summary>
        <p className="muted">Land, woods and water left on Random follow the location.</p>
        <ChoiceGroup
          label="Land"
          value={terrain}
          onChange={setTerrain}
          options={[
            { value: 'random', label: 'Random' },
            { value: 'flat', label: 'Flat' },
            { value: 'rolling', label: 'Rolling' },
            { value: 'hilly', label: 'Very hilly' },
          ]}
        />
        <ChoiceGroup
          label="Woods"
          value={woods}
          onChange={setWoods}
          options={[
            { value: 'random', label: 'Random' },
            { value: 'sparse', label: 'Sparse' },
            { value: 'normal', label: 'Normal' },
            { value: 'thick', label: 'Thick' },
          ]}
        />
        <ChoiceGroup
          label="Lake"
          value={lake}
          onChange={setLake}
          options={[
            { value: 'random', label: 'Random' },
            { value: 'none', label: 'None' },
            { value: 'small', label: 'Small' },
            { value: 'large', label: 'Large' },
          ]}
        />
        <ChoiceGroup
          label="Rivers"
          value={rivers}
          onChange={setRivers}
          options={[
            { value: 'random', label: 'Random' },
            { value: 'none', label: 'None' },
            { value: 'one', label: 'One' },
            { value: 'two', label: 'Two' },
          ]}
        />
        <ChoiceGroup
          label="Creeks"
          value={creeks}
          onChange={setCreeks}
          options={[
            { value: 'random', label: 'Random' },
            { value: 'none', label: 'None' },
            { value: 'few', label: 'A few' },
            { value: 'many', label: 'Many' },
          ]}
        />
        <ChoiceGroup
          label="Map size"
          value={mapSize}
          onChange={setMapSize}
          options={[
            { value: 'small', label: 'Small (100 × 75)' },
            { value: 'medium', label: 'Medium (140 × 105)' },
            { value: 'large', label: 'Large (180 × 135)' },
          ]}
        />
        <label>
          Map seed (optional)
          <input aria-label="Map seed" value={seedText} onChange={(e) => setSeedText(e.target.value)} maxLength={30} placeholder="Leave empty for a new map" />
        </label>
      </details>
      <label>
        <input type="checkbox" aria-label="Cozy mode" checked={cozy} onChange={(e) => setCozy(e.target.checked)} /> Cozy mode: shortages only slow things down; nobody leaves
      </label>
      <p className="muted">
        One family settles by a street in the hills. Guide them through two years: assign work, prepare for winter,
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
          <button aria-label="Sound effects and nature" aria-pressed={sound.settings.sfx} onClick={() => sound.change({ ...sound.settings, sfx: !sound.settings.sfx })}>
            🔔 Sound effects &amp; nature
          </button>
        </>
      )}
      <button aria-label="Lighting effects" aria-pressed={fx.effects} title="Bloom, sun haze and colour grading. Turn off on slower machines." onClick={() => graphics.set({ ...fx, effects: !fx.effects })}>
        ☀ Lighting effects
      </button>
      <button aria-label="Resolution" title="Auto lowers sharpness when the frame rate drops; Sharp renders at full screen resolution; Fast renders at standard resolution for slower machines." onClick={() => graphics.set({ ...fx, resolution: RESOLUTION_NEXT[fx.resolution] })}>
        ▦ Resolution: {RESOLUTION_LABEL[fx.resolution]}
      </button>
      <button aria-label="Grass" title="Full grows the meadow thick and tall; Reduced halves the blades, for slower machines." onClick={() => graphics.set({ ...fx, grass: GRASS_NEXT[fx.grass] })}>
        🌾 Grass: {GRASS_LABEL[fx.grass]}
      </button>
      <button onClick={back}>Back</button>
    </div>
  );
}
