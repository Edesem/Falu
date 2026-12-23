import { useEffect, useRef, useState } from 'react';
import { NODES, nodeState } from '../sim/progression';
import { unlockSentence, unlockedList } from '../sim/unlocks';
import { useGame } from './useGame';
import { Icon } from './icons';

const SHOW_MS = 7000;

/** Adds a message to one already showing, so two things in the same moment are both told. */
const join = (shown: string | null, next: string) => (shown ? `${shown} · ${next}` : next);

/** A small celebration when the village learns to build something new. */
export function UnlockCelebration() {
  const game = useGame();
  const unlocked = unlockedList(game.state);
  const count = unlocked.length;
  const seen = useRef({ gameId: game.gameId, count });
  const [message, setMessage] = useState<string | null>(null);
  const [big, setBig] = useState(false);

  useEffect(() => {
    const was = seen.current;
    seen.current = { gameId: game.gameId, count };
    if (was.gameId !== game.gameId) setMessage(null);
    else if (count > was.count) setMessage((m) => join(m, unlockSentence(unlocked.slice(was.count))));
  }, [game.gameId, count, unlocked]);

  // A deed done makes a node available but spends nothing: say so, once, so the player knows a Learn button waits.
  const available = NODES.filter((n) => nodeState(game.state, n.id) === 'available').map((n) => n.id);
  const availableKey = available.join(',');
  const seenAvailable = useRef({ gameId: game.gameId, ids: new Set(available) });
  useEffect(() => {
    const was = seenAvailable.current;
    seenAvailable.current = { gameId: game.gameId, ids: new Set(available) };
    if (was.gameId !== game.gameId) return;
    const fresh = available.filter((id) => !was.ids.has(id));
    if (fresh.length === 0) return;
    const names = fresh.map((id) => NODES.find((n) => n.id === id)!.name);
    setMessage((m) => join(m, names.length > 2 ? `${names.length} new nodes in Know-how are ready to learn.` : `You can now learn ${names.join(' and ')} in Know-how.`));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [game.gameId, availableKey]);

  const noticeCount = game.state.goals.notices.length;
  useEffect(() => {
    if (noticeCount === 0) return;
    const notices = game.state.goals.notices;
    const text = notices.map((n) => `${n.big ? 'Ambition achieved' : 'Goal reached'}: ${n.text} (+${n.reward} Renown)`).join(' · ');
    if (notices.some((n) => n.big)) setBig(true);
    setMessage((m) => join(m, text));
    game.dispatch({ type: 'dismissGoalNotices' });
  }, [noticeCount, game]);

  // Rumours, finds, and how a card's choice turned out.
  const newsCount = game.state.news.length;
  useEffect(() => {
    if (newsCount === 0) return;
    const text = game.state.news.join(' · ');
    setMessage((m) => join(m, text));
    game.dispatch({ type: 'dismissNews' });
  }, [newsCount, game]);

  useEffect(() => {
    if (!message) return;
    const timer = setTimeout(() => { setMessage(null); setBig(false); }, SHOW_MS);
    return () => clearTimeout(timer);
  }, [message]);

  if (!message) return null;
  return (
    <div className={`toast celebration${big ? ' big' : ''}`} role="status" data-testid="celebration" key={message}>
      <Icon name="sparkle" size={27} />
      <span>{message}</span>
      <button className="small" aria-label="Dismiss celebration" onClick={() => { setMessage(null); setBig(false); }}>
        <Icon name="close" />
      </button>
    </div>
  );
}
