import { useEffect, useRef, useState } from 'react';
import { formatDate } from '../sim/calendar';
import type { SaveInfo } from '../sim/saves';
import { useGame } from './useGame';

/** When a village was last played, in words: the day is what tells saves apart, not the minute. */
export function playedWhen(savedAt: number, now = Date.now()): string {
  const midnight = (t: number) => new Date(t).setHours(0, 0, 0, 0);
  const days = Math.round((midnight(now) - midnight(savedAt)) / 86_400_000);
  if (days <= 0) return 'Played today';
  if (days === 1) return 'Played yesterday';
  return `Played ${new Date(savedAt).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' })}`;
}

const people = (n: number) => (n === 1 ? '1 person' : `${n} people`);

/** Every saved village, the latest first: pick one to carry on with it, or delete it (asked twice). */
export function LoadGame({ onLoad }: { onLoad: (id: string) => void }) {
  const game = useGame();
  const [saves, setSaves] = useState(() => game.saves());
  const [asking, setAsking] = useState<string | null>(null);
  /** Where the keyboard goes once the list is redrawn. */
  const [focus, setFocus] = useState<{ id: string; on: 'load' | 'delete' } | null>(() => (saves[0] ? { id: saves[0].id, on: 'load' } : null));
  const list = useRef<HTMLUListElement>(null);
  useEffect(() => {
    if (!focus) return;
    list.current?.querySelector<HTMLElement>(`[data-id="${focus.id}"] .save-${focus.on}`)?.focus();
  }, [focus]);

  const keep = (id: string) => {
    setAsking(null);
    setFocus({ id, on: 'delete' });
  };
  const remove = (save: SaveInfo) => {
    const at = saves.indexOf(save);
    game.deleteSave(save.id);
    const left = game.saves();
    const next = left[Math.min(at, left.length - 1)];
    setSaves(left);
    setAsking(null);
    setFocus(next ? { id: next.id, on: 'load' } : null);
  };

  if (!saves.length) return <p className="muted">No saved villages yet.</p>;
  return (
    <ul className="save-list" aria-label="Saved villages" ref={list}>
      {saves.map((s, i) => {
        const facts = `${formatDate(s.day)} · ${people(s.people)}`;
        const where = `${s.location ? `${s.location} · ` : ''}${playedWhen(s.savedAt)}`;
        return (
          <li key={s.id} data-id={s.id}>
            {asking === s.id ? (
              <div className="save-confirm" role="group" aria-label={`Delete ${s.name}`} onKeyDown={(e) => e.key === 'Escape' && keep(s.id)}>
                <p>Delete {s.name} for good? It cannot be brought back.</p>
                <button type="button" autoFocus onClick={() => keep(s.id)}>Keep it</button>
                <button type="button" className="primary" onClick={() => remove(s)}>Delete for good</button>
              </div>
            ) : (
              <>
                <button type="button" className="save-load" aria-label={`Load ${s.name}, ${facts}, ${where}`} onClick={() => onLoad(s.id)}>
                  <span className="save-name">
                    <b>{s.name}</b>
                    {i === 0 && <span className="save-latest">Latest</span>}
                  </span>
                  <span id={`save-facts-${s.id}`}>{facts}</span>
                  <small>{where}</small>
                </button>
                <button type="button" className="save-delete" aria-label={`Delete ${s.name}`} aria-describedby={`save-facts-${s.id}`} title={`Delete ${s.name}`} onClick={() => setAsking(s.id)}>
                  <svg className="px-cross" viewBox="0 0 5 5" shapeRendering="crispEdges" aria-hidden="true"><path d="M0 0h1v1H0zM4 0h1v1H4zM1 1h1v1H1zM3 1h1v1H3zM2 2h1v1H2zM1 3h1v1H1zM3 3h1v1H3zM0 4h1v1H0zM4 4h1v1H4z" fill="currentColor" /></svg>
                </button>
              </>
            )}
          </li>
        );
      })}
    </ul>
  );
}
