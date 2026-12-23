import { useEffect, useRef, useState } from 'react';
import { NODES, nodeById, nodeState } from '../sim/progression';
import { unlockSentence, unlockedList } from '../sim/unlocks';
import { useGame } from './useGame';
import { Icon } from './icons';

const SHOW_MS = 7000;

interface Toast {
  id: number;
  text: string;
  /** An ambition achieved gets the gold look. */
  big: boolean;
}

/**
 * The first toast is the one showing. A new message joins one of its own look that is still waiting,
 * so the queue stays short and no message stretches the time of the one on screen.
 */
function enqueue(queue: Toast[], id: number, text: string, big: boolean): Toast[] {
  const waiting = queue.findIndex((t, i) => i > 0 && t.big === big);
  if (waiting < 0) return [...queue, { id, text, big }];
  return queue.map((t, i) => (i === waiting ? { ...t, text: `${t.text} · ${text}` } : t));
}

/** A small celebration when the village learns to build something new. */
export function UnlockCelebration() {
  const game = useGame();
  const unlocked = unlockedList(game.state);
  const count = unlocked.length;
  const seen = useRef({ gameId: game.gameId, count });
  const [queue, setQueue] = useState<Toast[]>([]);
  const shown = queue[0];
  // Never reused, so each toast that comes to the front starts its own timer.
  const lastId = useRef(0);

  // A deed done makes a node available but spends nothing: say so, once, so the player knows where to look.
  const available = NODES.filter((n) => nodeState(game.state, n.id) === 'available').map((n) => n.id);
  const availableKey = available.join(',');
  const seenAvailable = useRef({ gameId: game.gameId, ids: new Set(available) });
  const noticeCount = game.state.goals.notices.length;
  // Rumours, finds, and how a card's choice turned out.
  const newsCount = game.state.news.length;

  // One effect for every source, so what happens in the same moment is told together.
  useEffect(() => {
    const was = seen.current;
    seen.current = { gameId: game.gameId, count };
    const wasAvailable = seenAvailable.current;
    // Everything announced in this game is remembered: a deed undone and redone is not news.
    const before = wasAvailable.gameId === game.gameId ? wasAvailable.ids : [];
    seenAvailable.current = { gameId: game.gameId, ids: new Set([...before, ...available]) };
    const small: string[] = [];
    const big: string[] = [];
    if (was.gameId !== game.gameId) setQueue([]);
    else {
      if (count > was.count) small.push(unlockSentence(unlocked.slice(was.count)));
      const fresh = available.filter((id) => !wasAvailable.ids.has(id));
      if (fresh.length > 2) small.push(`${fresh.length} new nodes in Know-how have their deed done.`);
      else if (fresh.length > 0) {
        const nodes = fresh.map(nodeById);
        const within = nodes.filter((n) => n.renownCost <= game.state.renown);
        const names = within.map((n) => n.name).join(' and ');
        // Each may be affordable alone and not together.
        if (within.reduce((sum, n) => sum + n.renownCost, 0) > game.state.renown) small.push(`${names} are ready to learn in Know-how, but there is not enough Renown for both.`);
        else if (within.length > 0) small.push(`You can now learn ${names} in Know-how.`);
        for (const n of nodes.filter((n) => n.renownCost > game.state.renown)) small.push(`The deed for ${n.name} is done: learning it in Know-how needs ${n.renownCost} Renown.`);
      }
    }
    const notices = game.state.goals.notices;
    for (const n of notices) (n.big ? big : small).push(`${n.big ? 'Ambition achieved' : 'Goal reached'}: ${n.text} (+${n.reward} Renown)`);
    small.push(...game.state.news);
    for (const [texts, isBig] of [[big, true], [small, false]] as const) {
      if (texts.length === 0) continue;
      const id = ++lastId.current;
      setQueue((q) => enqueue(q, id, texts.join(' · '), isBig));
    }
    if (notices.length > 0) game.dispatch({ type: 'dismissGoalNotices' });
    if (game.state.news.length > 0) game.dispatch({ type: 'dismissNews' });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [game, game.gameId, count, availableKey, noticeCount, newsCount]);

  const shownId = shown?.id;
  useEffect(() => {
    if (shownId === undefined) return;
    const timer = setTimeout(() => setQueue((q) => q.slice(1)), SHOW_MS);
    return () => clearTimeout(timer);
  }, [shownId]);

  if (!shown) return null;
  return (
    <div className={`toast celebration${shown.big ? ' big' : ''}`} role="status" data-testid="celebration" key={shown.id}>
      <Icon name="sparkle" size={27} />
      <span>{shown.text}</span>
      <button className="small" aria-label="Dismiss celebration" onClick={() => setQueue((q) => q.slice(1))}>
        <Icon name="close" />
      </button>
    </div>
  );
}
