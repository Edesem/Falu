import { useEffect, useRef, useState } from 'react';
import { unlockSentence, unlockedList } from '../sim/unlocks';
import { useGame } from './useGame';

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

  const noticeCount = game.state.goals.notices.length;
  useEffect(() => {
    if (noticeCount === 0) return;
    const notices = game.state.goals.notices;
    const text = notices.map((n) => `${n.big ? 'Ambition achieved' : 'Goal reached'}: ${n.text} (+${n.reward} Renown)`).join(' · ');
    if (notices.some((n) => n.big)) setBig(true);
    setMessage((m) => join(m, text));
    game.dispatch({ type: 'dismissGoalNotices' });
  }, [noticeCount, game]);

  useEffect(() => {
    if (!message) return;
    const timer = setTimeout(() => { setMessage(null); setBig(false); }, SHOW_MS);
    return () => clearTimeout(timer);
  }, [message]);

  if (!message) return null;
  return (
    <div className={`toast celebration${big ? ' big' : ''}`} role="status" data-testid="celebration" key={message}>
      <span aria-hidden>✨</span>
      <span>{message}</span>
      <button className="small" aria-label="Dismiss celebration" onClick={() => { setMessage(null); setBig(false); }}>
        ✕
      </button>
    </div>
  );
}
