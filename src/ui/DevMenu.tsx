import { isBuilding, openSites } from '../sim/sites';
import { Fragment, useEffect, useState } from 'react';
import { calendarOf, capitalise, SEASONS } from '../sim/calendar';
import balance from '../sim/balance.json';
import { exploredFraction } from '../sim/fog';
import { TIERS } from '../sim/progression';
import { clockHour, fractionAt } from '../view/daylight';
import { isGameKey } from './useKeyboardControls';
import { Icon } from './icons';
import { BUILDING_LABELS } from './labels';
import { useUi } from './uiState';
import { useGame } from './useGame';

/** Dev tools show in `npm run dev`, or in any build opened with `?dev` in the address. */
export function devMenuAvailable(isDev: boolean, search: string): boolean {
  return isDev || new URLSearchParams(search).has('dev');
}

const TIMES: { label: string; hour: number }[] = [
  { label: 'Dawn', hour: 5.5 },
  { label: 'Morning', hour: 8 },
  { label: 'Noon', hour: 12 },
  { label: 'Afternoon', hour: 16 },
  { label: 'Sunset', hour: 18.5 },
  { label: 'Evening', hour: 21 },
  { label: 'Night', hour: 23 },
];

function formatHour(h: number): string {
  const hh = Math.floor(h) % 24;
  const mm = Math.floor((h % 1) * 60);
  return `${String(hh).padStart(2, '0')}:${String(mm).padStart(2, '0')}`;
}

/** Developer panel, toggled with the backtick key: season, time of day, time skips, village rank, building sites, stock and fog. */
export function DevMenu({ available = devMenuAvailable(import.meta.env.DEV, window.location.search) }: { available?: boolean }) {
  const game = useGame();
  const { focusOn } = useUi();
  const [open, setOpen] = useState(false);
  useEffect(() => {
    if (!available) return;
    const onKey = (e: KeyboardEvent) => {
      if ((e.key === '`' || e.code === 'Backquote') && isGameKey(e)) setOpen((o) => !o);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [available]);
  if (!available || !open) return null;

  const date = calendarOf(game.state.day);
  const season = date.season;
  const hour = clockHour(game.dayFraction, season);
  // Sites of the same kind are numbered in the order they were marked out, to tell their buttons apart.
  const sites = openSites(game.state).map((site) => ({ site, label: isBuilding(site) ? BUILDING_LABELS[site.kind] : 'House plot' }));
  const named = sites.map(({ site, label }, i) => {
    const same = sites.filter((s) => s.label === label);
    return { site, name: same.length > 1 ? `${label} ${same.indexOf(sites[i]) + 1}` : label };
  });
  return (
    <aside className="dev-menu" role="dialog" aria-label="Dev menu">
      <header>
        <strong>Dev menu</strong>
        <button className="small" aria-label="Close dev menu" onClick={() => setOpen(false)}><Icon name="close" /></button>
      </header>
      <p className="dev-readout">
        Day {game.state.day} · Year {date.year}, {capitalise(season)} {date.dayOfSeason}/{balance.daysPerSeason} · {formatHour(hour)}
      </p>

      <div className="dev-body">
        <h4>Season (skips ahead to it)</h4>
        <div className="dev-row dev-4">
          {SEASONS.map((s) => (
            <button key={s} aria-pressed={s === season} onClick={() => game.skipToSeason(s)}>{capitalise(s)}</button>
          ))}
        </div>

        <h4>Time of day</h4>
        <div className="dev-row dev-4">
          {TIMES.map((t) => (
            <button key={t.label} onClick={() => game.setDayFraction(fractionAt(t.hour, season))}>{t.label}</button>
          ))}
        </div>
        <input
          type="range"
          aria-label="Time of day"
          min={0}
          max={1}
          step={0.005}
          value={game.dayFraction}
          onChange={(e) => game.setDayFraction(Number(e.target.value))}
        />

        <h4>Time skip</h4>
        <div className="dev-row dev-4">
          <button onClick={() => game.skipDays(1)}>+1 day</button>
          <button onClick={() => game.skipDays(7)}>+7 days</button>
          <button onClick={() => game.skipDays(balance.daysPerSeason)}>+1 season</button>
          <button onClick={() => game.skipDays(balance.daysPerSeason * SEASONS.length)}>+1 year</button>
        </div>

        <h4>Village rank (and its know-how)</h4>
        <div className="dev-row dev-2">
          {TIERS.map((t, i) => (
            <button
              key={t.id}
              aria-pressed={i === game.state.progression.tier}
              onClick={() => {
                game.setTier(i);
                game.learnAll(i);
              }}
            >
              {t.name.en}
            </button>
          ))}
          <button
            className="dev-wide"
            onClick={() => {
              game.setTier(TIERS.length - 1);
              game.learnAll(TIERS.length - 1);
            }}
          >
            Unlock all buildings
          </button>
        </div>

        <h4>Building sites</h4>
        <div className="dev-row dev-sites">
          {named.map(({ site, name }) => (
            <Fragment key={site.id}>
              <button onClick={() => game.finishBuilding(site.id)}>
                Finish {name} ({Math.floor((site.progress / site.required) * 100)}%)
              </button>
              <button aria-label={`Show ${name}`} onClick={() => focusOn(site.x, site.y)}>Show</button>
            </Fragment>
          ))}
        </div>
        {!sites.length && <p className="dev-hint">No building sites.</p>}

        <h4>Cheats</h4>
        <div className="dev-row dev-2">
          <button onClick={() => game.grantResources(100)}>+100 of everything</button>
          <button onClick={() => game.grantProducts(20)}>+20 of each learned product</button>
          <button onClick={() => game.grantRenown(25)}>+25 Renown</button>
          <button disabled={!game.state.goals.active.length} onClick={() => game.completeGoal(game.state.goals.active[0].id)}>Complete a goal</button>
          <button onClick={() => game.revealMap()}>Reveal map ({Math.round(exploredFraction(game.state) * 100)}%)</button>
        </div>
        <p className="dev-hint">Press ` to show or hide. Skipping runs the real daily simulation; going back is not possible.</p>
      </div>
    </aside>
  );
}
