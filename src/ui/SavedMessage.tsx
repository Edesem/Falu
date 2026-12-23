import { useEffect, useState } from 'react';
import { onDaySaved } from './autosave';
import { useGame } from './useGame';

/** How long the message stays up. */
export const SAVED_MESSAGE_MS = 2500;

/** A small "Game saved" note, shown when the autosave has written a newly begun day. */
export function SavedMessage() {
  const game = useGame();
  /** Goes up with each save, so a new one starts the message's time afresh; 0 hides it. */
  const [shown, setShown] = useState(0);

  useEffect(() => onDaySaved(game, () => setShown((n) => n + 1)), [game]);

  useEffect(() => {
    if (!shown) return;
    const timer = setTimeout(() => setShown(0), SAVED_MESSAGE_MS);
    return () => clearTimeout(timer);
  }, [shown]);

  // The region stays on the page: screen readers miss one that arrives together with its words.
  return <div role="status">{shown > 0 && <span className="saved-message">Game saved</span>}</div>;
}
