import { useEffect, useLayoutEffect, useRef, useState, useSyncExternalStore } from 'react';
import { CompetitionChoice } from './CompetitionChoice';
import { clockText, dayPeriod, hourOf } from './clock';
import { formatDate } from '../sim/calendar';
import { RESOURCES } from '../sim/state';
import type { Speed } from '../sim/store';
import { idleVillagers } from '../sim/orders';
import { villagerPosition } from '../sim/positions';
import { dailyDelta } from '../sim/tick';
import { graphics } from '../view/graphics';
import { goodName, visibleProducts } from '../sim/workshops';
import balance from '../sim/balance.json';
import { Coin, Icon, type IconName } from './icons';
import { GoodIcon } from './goodIcons';
import { useAudio } from './audio';
import { AudioDialog } from './AudioDialog';
import { PictureChoices } from './PictureChoices';
import { fmt, fmtDelta, RESOURCE_LABELS, runwayText } from './labels';
import { useUi } from './uiState';
import { isGameKey } from './useKeyboardControls';
import { useGame } from './useGame';
import { MAX_VILLAGE_NAME } from '../sim/commands';

/** The village name. Click it to rename the village: it shows a small pencil so it looks editable. */
function VillageName() {
  const game = useGame();
  const { state } = game;
  const [editing, setEditing] = useState(false);
  const [text, setText] = useState('');
  const cancelled = useRef(false);
  const save = () => {
    // An empty name is dropped quietly: the old name stays.
    if (!cancelled.current && text.trim() && text.trim() !== state.villageName) game.dispatch({ type: 'renameVillage', name: text });
    setEditing(false);
  };
  if (editing) {
    return (
      <span className="village-name editing">
        <input
          aria-label="Village name"
          value={text}
          maxLength={MAX_VILLAGE_NAME}
          autoFocus
          onFocus={(e) => e.currentTarget.select()}
          onChange={(e) => setText(e.target.value)}
          onBlur={save}
          onKeyDown={(e) => {
            e.stopPropagation();
            if (e.key === 'Enter') save();
            if (e.key === 'Escape') {
              cancelled.current = true;
              setEditing(false);
            }
          }}
        />
      </span>
    );
  }
  return (
    <button
      className="village-name"
      aria-label={`Rename village (${state.villageName})`}
      title={`${state.location}. Click to rename the village.`}
      onClick={() => {
        setText(state.villageName);
        cancelled.current = false;
        setEditing(true);
      }}
    >
      <b>{state.villageName}</b>
      <Icon name="edit" size={13} />
    </button>
  );
}

const SPEEDS: { speed: Speed; label: string; icon: IconName }[] = [
  { speed: 'paused', label: 'Pause', icon: 'pause' },
  { speed: 'normal', label: 'Normal', icon: 'play' },
];

const PERIOD_ICON: Record<string, IconName> = { Morning: 'morning', Afternoon: 'day', Evening: 'morning', Night: 'night' };

/** Food and wood are always on show: the village lives and heats on them. Others appear once the village has some or makes some. */
const ALWAYS_SHOWN: readonly string[] = ['food', 'wood'];

/** A stock that would last longer than a season is not worth a warning. */
const WARN_WITHIN_DAYS = balance.daysPerSeason;

/**
 * One stock in the top bar: its picture, name and amount. Its rate shows only when it would run out within a season, with
 * how long it will last; the full rate is in the tooltip, and a narrow window drops it from the bar (`.rate`).
 */
function Stock({ id, name, stock, delta }: { id: string; name: string; stock: number; delta: number }) {
  const losing = Math.round(delta * 10) < 0 && stock / -delta <= WARN_WITHIN_DAYS;
  const runway = losing ? runwayText(stock, delta) : null;
  return (
    <span className={`resource${losing ? ' losing' : ''}`} data-testid={`res-${id}`} title={`${name}: ${fmtDelta(delta)}`}>
      {id === 'coins' ? (
        <span className="coin-plate">
          <Coin />
        </span>
      ) : (
        <GoodIcon good={id} label={name} />
      )}
      <span className="stock-name">{name}</span>{' '}
      <span className="stock-amount">
        <b>{fmt(stock)}</b>
        {losing && (
          <small className="neg">
            {' '}
            <span className={runway ? 'rate' : undefined}>
              {fmtDelta(delta)}
              {runway && ' · '}
            </span>
            {runway}
          </small>
        )}
      </span>
    </span>
  );
}

/** One named row of stocks. An empty one is left out. */
function Lane({ name, stocks }: { name: string; stocks: React.ReactNode[] }) {
  if (stocks.length === 0) return null;
  return (
    <div className="lane" role="group" aria-label={name}>
      <span className="lane-name" aria-hidden="true">
        {name}
      </span>
      <span className="lane-stocks">{stocks}</span>
    </div>
  );
}

/** The time of day. The store's clock runs between store changes, so this looks at it a few times a second. */
function Clock() {
  const game = useGame();
  const read = () => Math.floor(hourOf(game.state.day, game.dayFraction) * 12); // changes every 5 game minutes
  const [, setStep] = useState(read);
  useEffect(() => {
    const id = setInterval(() => setStep(read()), 250);
    return () => clearInterval(id);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [game]);
  const hour = hourOf(game.state.day, game.dayFraction);
  const period = dayPeriod(hour);
  return (
    <span className="clock" data-testid="clock" title="Time of day">
      <Icon name={PERIOD_ICON[period]} size={16} /> {clockText(Math.floor(hour * 12) / 12)} <small>{period}</small>
    </span>
  );
}

export function TopBar({ onNewGame }: { onNewGame?: () => void } = {}) {
  const game = useGame();
  const { state } = game;
  const delta = dailyDelta(state);
  const sound = useAudio();
  const { selection, select, tool, photo, focusOn } = useUi();
  const fx = useSyncExternalStore(graphics.subscribe, () => graphics.settings);
  const idle = idleVillagers(state);
  // A resource that has appeared stays on the bar, even at 0, so the player sees what has run out.
  const seen = useRef(new Set<string>());
  // Each press goes to the next idle villager after the one already selected, and takes the camera there.
  const selectNextIdle = () => {
    const at = selection?.type === 'villager' ? idle.findIndex((v) => v.id === selection.id) : -1;
    const next = idle[(at + 1) % idle.length];
    if (!next) return;
    select({ type: 'villager', id: next.id });
    focusOn(...villagerPosition(state, next, game.dayFraction, true));
  };
  const [menuOpen, setMenuOpen] = useState(false);
  const menu = useRef<HTMLSpanElement>(null);
  const menuButton = useRef<HTMLButtonElement>(null);
  const [audioOpen, setAudioOpen] = useState(false);
  // Esc opens the menu when it has nothing else to do: no dialog, build tool, photo mode or dock panel to put away.
  // (The dock panel is still in the page while this runs, as its own Esc handler has not re-rendered yet.)
  useEffect(() => {
    if (menuOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'Escape' || e.repeat || !isGameKey(e)) return;
      if (tool || photo || document.querySelector('.modal-backdrop, .dock-panel')) return;
      setMenuOpen(true);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [menuOpen, tool, photo]);
  // On a short screen the menu is taller than what is below the bar: it takes that room and scrolls.
  const popup = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    if (!menuOpen) return;
    const fit = () => {
      const el = popup.current;
      if (el) el.style.maxHeight = `${Math.max(0, window.innerHeight - el.getBoundingClientRect().top - 12)}px`;
    };
    fit();
    window.addEventListener('resize', fit);
    return () => window.removeEventListener('resize', fit);
  }); // every render: what the bar shows can push the menu down
  // Like any pop-up menu: Esc or a click anywhere else closes it.
  useEffect(() => {
    if (!menuOpen) return;
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && setMenuOpen(false);
    const onPointer = (e: PointerEvent) => {
      if (!menu.current?.contains(e.target as Node)) setMenuOpen(false);
    };
    window.addEventListener('keydown', onKey);
    window.addEventListener('pointerdown', onPointer);
    return () => {
      window.removeEventListener('keydown', onKey);
      window.removeEventListener('pointerdown', onPointer);
    };
  }, [menuOpen]);
  return (
    <header className="topbar">
      <VillageName />
      <strong className="date">{formatDate(state.day)}</strong>
      <Clock />
      <span className="speeds">
        {SPEEDS.map((s) => {
          // An open event card keeps the clock stopped (see `setSpeed`), so play says so instead of doing nothing.
          const shut = s.speed !== 'paused' && state.events.pending !== undefined;
          return (
            <button
              key={s.speed}
              aria-label={s.label}
              aria-pressed={game.speed === s.speed}
              disabled={shut}
              title={shut ? 'Answer the card first' : undefined}
              onClick={() => game.setSpeed(s.speed)}
            >
              <Icon name={s.icon} size={16} />
            </button>
          );
        })}
      </span>
      <span className="bar-end">
        {idle.length > 0 && (
          <button
            className="idle-count"
            aria-label={`${idle.length} idle villagers: select next`}
            title="Go to the next idle villager"
            onClick={selectNextIdle}
          >
            <Icon name="idle" size={16} /> {idle.length} idle
          </button>
        )}
        <span className="menu" ref={menu}>
          <button ref={menuButton} aria-label="Menu" title="Menu" aria-expanded={menuOpen} onClick={() => setMenuOpen(!menuOpen)}>
            <Icon name="menu" size={18} />
          </button>
          {menuOpen && (
            <div className="menu-popup" ref={popup}>
              {sound && (
                <>
                  <h3>Sound</h3>
                  <button
                    aria-haspopup="dialog"
                    onClick={() => {
                      // Focus returns here when the window closes; the button being clicked is about to go.
                      menuButton.current?.focus();
                      setMenuOpen(false);
                      setAudioOpen(true);
                    }}
                  >
                    Audio settings…
                  </button>
                </>
              )}
              <h3>Picture</h3>
              <button aria-label="Lighting effects" aria-pressed={fx.effects} title="Bloom, sun haze and colour grading. Turn off on slower machines." onClick={() => graphics.set({ ...fx, effects: !fx.effects })}>
                Lighting effects
              </button>
              <button aria-label="Pixel look" aria-pressed={fx.pixelLook} title="Draws the village like the menus: big square pixels, the map's colours and dark outlines. Colours and outlines need lighting effects on." onClick={() => graphics.set({ ...fx, pixelLook: !fx.pixelLook })}>
                Pixel look
              </button>
              <PictureChoices compact />
              <h3>Game</h3>
              <label className="cozy" title="Shortages only slow things down; nobody leaves">
                <input
                  type="checkbox"
                  aria-label="Cozy"
                  checked={state.settings.cozy}
                  onChange={(e) => game.dispatch({ type: 'setCozy', cozy: e.target.checked })}
                />{' '}
                Cozy mode
              </label>
              <CompetitionChoice compact value={state.settings.competition} onChange={(competition) => game.dispatch({ type: 'setCompetition', competition })} />
              {onNewGame && (
                <>
                  <hr />
                  <button title="Keeps a checkpoint that only Save replaces" onClick={() => { game.save(undefined, 'manual'); setMenuOpen(false); }}>Save</button>
                  <button title="Goes back to your last Save" disabled={!game.hasSave(undefined, 'manual')} onClick={() => { game.load(undefined, 'manual'); setMenuOpen(false); }}>Load</button>
                  <button onClick={() => { setMenuOpen(false); onNewGame(); }}>Main menu</button>
                </>
              )}
            </div>
          )}
        </span>
      </span>
      <div className="stocks">
        <Lane
          name="Resources"
          stocks={RESOURCES.filter((r) => {
            const show = ALWAYS_SHOWN.includes(r) || seen.current.has(r) || state.resources[r] > 0 || Math.round(delta[r] * 10) !== 0;
            if (show) seen.current.add(r);
            return show;
          }).map((r) => (
            <Stock key={r} id={r} name={RESOURCE_LABELS[r]} stock={state.resources[r]} delta={delta[r]} />
          ))}
        />
        <Lane
          name="Products"
          stocks={visibleProducts(state)
            .filter((id) => (state.products[id] ?? 0) > 0 || Math.round((delta[id] ?? 0) * 10) !== 0)
            .map((id) => (
              <Stock key={id} id={id} name={goodName(id)} stock={Math.floor((state.products[id] ?? 0) + 1e-9) /* never more than a choice can spend */} delta={delta[id] ?? 0} />
            ))}
        />
      </div>
      {audioOpen && <AudioDialog onClose={() => setAudioOpen(false)} />}
    </header>
  );
}
