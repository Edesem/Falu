import { useMemo, useRef, useState, type KeyboardEvent } from 'react';
import type { LogKind } from '../sim/state';
import { Icon, type IconName } from './icons';
import { newsSections, startingAt, type NewsRow, type NewsView } from './newsRows';
import { RADIO_KEYS } from './radioKeys';
import { useGame } from './useGame';

/** The picture for each kind of news, and its name for screen readers and the tooltip. */
export const NEWS_KINDS: Record<LogKind, { icon: IconName; name: string }> = {
  birth: { icon: 'baby', name: 'Birth' },
  death: { icon: 'grave', name: 'Death' },
  love: { icon: 'heart', name: 'Love' },
  people: { icon: 'families', name: 'People' },
  warning: { icon: 'alert', name: 'Warning' },
  festival: { icon: 'festival', name: 'Festival' },
  event: { icon: 'speech', name: 'Event' },
  place: { icon: 'signpost', name: 'Discovery' },
  renown: { icon: 'star', name: 'Renown' },
  fame: { icon: 'product', name: 'Famous goods' },
  learned: { icon: 'knowhow', name: 'Know-how' },
  growth: { icon: 'village', name: 'Village' },
  house: { icon: 'build', name: 'House' },
  work: { icon: 'jobs', name: 'Work' },
};
const OTHER: { icon: IconName; name: string } = { icon: 'news', name: 'News' };

const VIEWS: { id: NewsView; label: string; about: string; empty: string }[] = [
  { id: 'all', label: 'All news', about: 'Everything that happened, day by day.', empty: 'Nothing has happened yet. Each day’s news will be written here.' },
  { id: 'chronicle', label: 'Chronicle', about: 'The moments worth remembering, year by year.', empty: 'The story has not begun. It starts with the first birth, wedding or festival.' },
];

/** Keys that scroll the list or press something in it; elsewhere they move the camera or pause the game. */
const LIST_KEYS = ['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'PageUp', 'PageDown', 'Home', 'End', ' '];

export function VillageLog() {
  const { gameId } = useGame();
  const [view, setView] = useState<NewsView>('all');
  const { label, about } = VIEWS.find((v) => v.id === view)!;
  const onKeyDown = (e: KeyboardEvent<HTMLButtonElement>, i: number) => {
    const step = RADIO_KEYS[e.key];
    if (!step) return;
    e.preventDefault();
    e.stopPropagation(); // the arrows would move the camera
    const next = step(i, VIEWS.length);
    setView(VIEWS[next].id);
    (e.currentTarget.parentElement?.children[next] as HTMLElement | undefined)?.focus();
  };
  return (
    <section className="panel log">
      <h2>News</h2>
      <div className="news-views" role="radiogroup" aria-label="Which news to show">
        {VIEWS.map((v, i) => (
          <button key={v.id} type="button" role="radio" aria-checked={v.id === view} tabIndex={v.id === view ? 0 : -1} onClick={() => setView(v.id)} onKeyDown={(e) => onKeyDown(e, i)}>
            {v.label}
          </button>
        ))}
      </div>
      <p className="news-about">{about}</p>
      {/* A loaded game starts again from its own latest news. */}
      <NewsList key={`${gameId} ${view}`} view={view} label={label} />
    </section>
  );
}

/** One view's news, from the latest back to `oldest`: the player opens older seasons (or years) one at a time. */
function NewsList({ view, label }: { view: NewsView; label: string }) {
  const { state } = useGame();
  const { log, day } = state;
  // The log only ever grows, in place.
  const sections = useMemo(() => newsSections(log, view, day), [log, log.length, view, day]); // eslint-disable-line react-hooks/exhaustive-deps
  const [oldest, setOldest] = useState(() => startingAt(sections));
  const list = useRef<HTMLDivElement>(null);
  const older = sections.filter((s) => s.id < oldest);
  const showOlder = () => {
    setOldest(older[0].id);
    // The last press takes the button away, so the focus moves to the list it was in.
    if (older.length === 1) list.current?.focus({ preventScroll: true });
  };
  return (
    <div ref={list} className="news-list" role="region" aria-label={label} tabIndex={0} onKeyDown={(e) => LIST_KEYS.includes(e.key) && e.stopPropagation()}>
      {sections.length === 0 && <p className="news-empty">{VIEWS.find((v) => v.id === view)!.empty}</p>}
      {sections.slice(0, sections.length - older.length).map((s) => (
        <section key={s.id}>
          <h3>{s.title}</h3>
          <ul>
            {s.groups.map((g) => (
              <li key={g.label} className="news-group">
                <span className="news-date">{g.label}</span>
                <ul>{g.rows.map((r) => <Row key={r.key} row={r} />)}</ul>
              </li>
            ))}
          </ul>
        </section>
      ))}
      {older.length > 0 && (
        <button type="button" className="news-older" onClick={showOlder}>
          <Icon name="down" /> Older news: {older[0].title}
        </button>
      )}
    </div>
  );
}

function Row({ row }: { row: NewsRow }) {
  const { icon, name } = (row.kind && NEWS_KINDS[row.kind]) ?? OTHER;
  return (
    <li className="news-row" data-level={row.level} data-kind={row.kind}>
      <span className="news-icon" title={name}><Icon name={icon} /></span>
      <div>
        <span className="sr-only">{name}:</span>
        {row.names ? (
          <details>
            <summary>{row.text} <Icon name="down" size={11} /></summary>
            <p className="news-detail">{row.names.join(', ')}</p>
          </details>
        ) : (
          <p>{row.text}</p>
        )}
        {row.detail && <p className="news-detail">{row.detail}</p>}
      </div>
    </li>
  );
}
