import { useEffect, useRef, useState } from 'react';
import { unlockSentence } from '../sim/unlocks';
import { useGame } from './useGame';

const SHOW_MS = 7000;

/** A small celebration when the village learns to build something new. */
export function UnlockCelebration() {
  const game = useGame();
  const unlocked = game.state.unlocked;
  const count = unlocked.length;
  const seen = useRef({ gameId: game.gameId, count });
  const [message, setMessage] = useState<string | null>(null);

  useEffect(() => {
    const was = seen.current;
    seen.current = { gameId: game.gameId, count };
    if (was.gameId !== game.gameId) setMessage(null);
    else if (count > was.count) setMessage(unlockSentence(unlocked.slice(was.count)));
  }, [game.gameId, count, unlocked]);

  const noticeCount = game.state.goals.notices.length;
  useEffect(() => {
    if (noticeCount === 0) return;
    const text = game.state.goals.notices.map((n) => `Goal reached: ${n.text} (+${n.reward} Renown)`).join(' · ');
    setMessage(text);
    game.dispatch({ type: 'dismissGoalNotices' });
  }, [noticeCount, game]);

  useEffect(() => {
    if (!message) return;
    const timer = setTimeout(() => setMessage(null), SHOW_MS);
    return () => clearTimeout(timer);
  }, [message]);

  if (!message) return null;
  return (
    <div className="toast celebration" role="status" data-testid="celebration" key={message}>
      <span aria-hidden>✨</span>
      <span>{message}</span>
      <button className="small" aria-label="Dismiss celebration" onClick={() => setMessage(null)}>
        ✕
      </button>
    </div>
  );
}
