import { useEffect, useId, useRef, useState, useSyncExternalStore, type KeyboardEvent } from 'react';
import { formatDate } from '../sim/calendar';
import { MAX_VILLAGE_NAME } from '../sim/commands';
import { graphics } from '../view/graphics';
import { useAudio } from './audio';
import { AudioDialog } from './AudioDialog';
import { GRASS_LABEL, RESOLUTION_LABEL } from './graphicsLabels';
import { MAP_SIZES, type CreeksChoice, type LakeChoice, type MapSize, type NewGameOptions, type RiversChoice, type TerrainChoice, type WoodsChoice } from '../sim/newGame';
import type { Culture } from '../sim/state';
import { roomForTwoRivers } from '../sim/water';
import { useGame } from './useGame';
import { LoadGame } from './LoadGame';
import { LocationMap } from './LocationMap';
import { RADIO_KEYS } from './radioKeys';
import { PixelTitle } from './PixelTitle';
import { paintBackdrop, titleFrame } from './titleScene';
import { LOOP } from './titleSprites';
import type { MapImage } from './mapPixels';

type Screen = 'main' | 'new' | 'load' | 'settings';

const DEFAULT_NAME = 'Újfalu';

let backdrop: MapImage | null = null;

/** Milliseconds between the steps of the mill's sails and the chimney smoke. */
const STEP_MS = 125;

/**
 * The pixel-art landscape behind the title screen. The backdrop is painted once per page load, in the location map's
 * palette; the mill's sails and the smoke are drawn over it a few times a second, or stay still under reduced motion.
 */
function TitleScene() {
  const canvas = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const el = canvas.current, ctx = el?.getContext('2d');
    if (!el || !ctx || typeof ImageData === 'undefined') return;
    const still = (backdrop ??= paintBackdrop());
    el.width = still.width;
    el.height = still.height;
    let step = 0, timer: ReturnType<typeof setInterval> | undefined;
    const draw = () => {
      const img = titleFrame(still, step);
      ctx.putImageData(new ImageData(img.data, img.width, img.height), 0, 0);
    };
    const calm = typeof matchMedia === 'function' ? matchMedia('(prefers-reduced-motion: reduce)') : null;
    const run = () => {
      clearInterval(timer);
      if (!calm?.matches) timer = setInterval(() => { step = (step + 1) % LOOP; draw(); }, STEP_MS);
    };
    draw();
    run();
    calm?.addEventListener('change', run);
    return () => {
      clearInterval(timer);
      calm?.removeEventListener('change', run);
    };
  }, []);
  return <canvas ref={canvas} className="title-scene" aria-hidden="true" />;
}

/**
 * The title screen: shown before any village exists. Everything on it is pixel art in the location map's palette:
 * a painted landscape behind, the name in big pixel letters, and the menus on a parchment panel.
 */
export function MainMenu({ ready = true, onStart }: { ready?: boolean; onStart: () => void }) {
  const [screen, setScreen] = useState<Screen>('main');
  return (
    <div className="main-menu">
      <TitleScene />
      <div className={screen === 'new' ? 'main-menu-card wide' : screen === 'settings' || screen === 'load' ? 'main-menu-card roomy' : 'main-menu-card'}>
        <header className="title-block">
          <h1><span className="sr-only">Falu</span><PixelTitle text="FALU" className="pixel-title" /></h1>
          <p className="tagline">A village in the Transylvanian hills, 1800</p>
        </header>
        <div className="px-panel">
          <div className="stitch" aria-hidden="true" />
          {screen === 'main' && <Main ready={ready} onStart={onStart} go={setScreen} />}
          {screen === 'load' && <Load onStart={onStart} back={() => setScreen('main')} />}
          {screen === 'new' && <NewGame onStart={onStart} back={() => setScreen('main')} />}
          {screen === 'settings' && <Settings back={() => setScreen('main')} />}
        </div>
      </div>
    </div>
  );
}

/** Loads saved villages for a screen, and keeps what to say when one cannot be. */
function useLoad(onStart: () => void) {
  const game = useGame();
  const [problem, setProblem] = useState<string | null>(null);
  const load = (id: string) => {
    let loaded: boolean;
    try {
      loaded = game.load(undefined, 'auto', id);
    } catch {
      loaded = false; // a corrupt or unsupported save
    }
    if (loaded) onStart();
    else setProblem('The saved game could not be loaded.');
  };
  return { load, alert: problem && <p role="alert" className="notice">{problem}</p> };
}

function Main({ ready, onStart, go }: { ready: boolean; onStart: () => void; go: (s: Screen) => void }) {
  const game = useGame();
  const { load, alert } = useLoad(onStart);
  const latest = ready ? game.saves()[0] : undefined;
  return (
    <nav className="menu-buttons" aria-label="Main menu">
      <button className={latest && 'primary continue'} disabled={!latest} onClick={() => latest && load(latest.id)}>
        Continue
        {latest && <small>{latest.name} · {formatDate(latest.day)}</small>}
      </button>
      <button onClick={() => go('new')}>New Game</button>
      <button disabled={!latest} onClick={() => go('load')}>Load Game</button>
      <button onClick={() => go('settings')}>Settings</button>
      {alert}
    </nav>
  );
}

function Load({ onStart, back }: { onStart: () => void; back: () => void }) {
  const { load, alert } = useLoad(onStart);
  return (
    <>
      <ScreenHead title="Load game" back={back} />
      <div className="menu-buttons">
        <LoadGame onLoad={load} />
        {alert}
      </div>
    </>
  );
}

/** The top of every sub-screen: Back on the left, the screen's name beside it. */
function ScreenHead({ title, back }: { title: string; back: () => void }) {
  return (
    <header className="screen-head">
      <button type="button" className="back-button" onClick={back}>
        <svg className="px-icon" viewBox="0 0 5 7" shapeRendering="crispEdges" aria-hidden="true"><path d="M3 0h2v1H3zM2 1h2v1H2zM1 2h2v1H1zM0 3h2v1H0zM1 4h2v1H1zM2 5h2v1H2zM3 6h2v1H3z" fill="currentColor" /></svg>
        Back
      </button>
      <h2>{title}</h2>
    </header>
  );
}

/** One on/off setting: a full-width row with its explanation and a switch. */
function SwitchRow({ label, name, hint, on, onToggle }: { label: string; name: string; hint: string; on: boolean; onToggle: () => void }) {
  return (
    <button type="button" className="switch-row" aria-label={name} aria-pressed={on} onClick={onToggle}>
      <span className="row-text"><b>{label}</b><small>{hint}</small></span>
      <span className="switch" aria-hidden="true" />
    </button>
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

/**
 * One setting shown as a row of buttons, one per choice, instead of a dropdown. It is a radio group:
 * one tab stop (the chosen button) and the arrow keys move the choice.
 */
function ChoiceGroup<T extends string>({ label, hint, value, options, onChange }: {
  label: string;
  hint?: string;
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
      {hint && <span className="choice-hint">{hint}</span>}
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
    <>
    <ScreenHead title="New village" back={back} />
    <form
      className="menu-buttons new-game"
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
      <div className="ng-basics">
      <label>
        <span className="choice-label">Village name</span>
        <input aria-label="Village name" value={name} onChange={(e) => setName(e.target.value)} maxLength={MAX_VILLAGE_NAME} autoFocus />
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
      </div>
      <LocationMap value={region} onChange={setRegion} />
      <div className="ng-options">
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
            { value: 'two', label: roomForTwoRivers(MAP_SIZES[mapSize].width, MAP_SIZES[mapSize].height) ? 'Two' : 'Two (one on this size)' },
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
        <label>
          <span className="choice-label">Map seed (optional)</span>
          <input aria-label="Map seed" value={seedText} onChange={(e) => setSeedText(e.target.value)} maxLength={30} placeholder="Leave empty for a new map" />
        </label>
      </details>
      <label className="cozy-row">
        <input type="checkbox" aria-label="Cozy mode" checked={cozy} onChange={(e) => setCozy(e.target.checked)} />
        <span className="row-text"><b>Cozy mode</b><small>Shortages only slow things down; nobody leaves.</small></span>
      </label>
      </div>
      <div className="ng-actions">
      <p className="muted">
        One family settles by a street in the hills. Guide them through two years: assign work, prepare for winter,
        and put on a harvest festival worth remembering.
      </p>
      <p className="muted">Space pauses. WASD, arrow keys or left-drag to move, right-drag to rotate, scroll to zoom.</p>
      <button type="submit" className="primary">Found the village</button>
      </div>
    </form>
    </>
  );
}

function Settings({ back }: { back: () => void }) {
  const sound = useAudio();
  const [audioOpen, setAudioOpen] = useState(false);
  const fx = useSyncExternalStore(graphics.subscribe, () => graphics.settings);
  return (
    <>
      <ScreenHead title="Settings" back={back} />
      <div className="menu-buttons settings">
        {sound && (
          <section aria-label="Sound">
            <h3>Sound</h3>
            <button className="switch-row" aria-haspopup="dialog" onClick={() => setAudioOpen(true)}>
              <span className="row-text">
                <b>Audio settings</b>
                <small>Sound on or off, and volumes for music, effects and nature.</small>
              </span>
            </button>
            {audioOpen && <AudioDialog onClose={() => setAudioOpen(false)} />}
          </section>
        )}
        <section aria-label="Graphics">
          <h3>Graphics</h3>
          <SwitchRow label="Lighting effects" name="Lighting effects" hint="Bloom, sun haze and colour grading. Turn off on slower machines." on={fx.effects} onToggle={() => graphics.set({ ...fx, effects: !fx.effects })} />
          <SwitchRow label="Pixel look" name="Pixel look" hint="Draws the village like the menus: big square pixels, the map's colours and dark outlines. Colours and outlines need lighting effects on." on={fx.pixelLook} onToggle={() => graphics.set({ ...fx, pixelLook: !fx.pixelLook })} />
          <ChoiceGroup
            label="Resolution"
            hint="Auto lowers sharpness when the frame rate drops. Sharp always uses full screen resolution; Fast uses standard resolution."
            value={fx.resolution}
            onChange={(resolution) => graphics.set({ ...fx, resolution })}
            options={(Object.keys(RESOLUTION_LABEL) as (keyof typeof RESOLUTION_LABEL)[]).map((value) => ({ value, label: RESOLUTION_LABEL[value] }))}
          />
          <ChoiceGroup
            label="Grass"
            hint="Full grows the meadow thick and tall; Reduced halves the blades, for slower machines."
            value={fx.grass}
            onChange={(grass) => graphics.set({ ...fx, grass })}
            options={(Object.keys(GRASS_LABEL) as (keyof typeof GRASS_LABEL)[]).map((value) => ({ value, label: GRASS_LABEL[value] }))}
          />
        </section>
      </div>
    </>
  );
}
