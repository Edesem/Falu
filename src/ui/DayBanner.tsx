import { useEffect, useRef, useState } from 'react';
import { useGame } from './useGame';

/** How long the banner stays up, fade in and fade out included. */
export const DAY_BANNER_MS = 4000;

/**
 * Big "Day N" text in the upper middle of the screen that fades in and out when a new day begins.
 * The night fast-forwards into the next day, so it appears as morning arrives. Not shown on load or a new game.
 */
export function DayBanner() {
  const game = useGame();
  const day = game.state.day;
  const seen = useRef({ gameId: game.gameId, day });
  const [shown, setShown] = useState<number | null>(null);

  useEffect(() => {
    const was = seen.current;
    seen.current = { gameId: game.gameId, day };
    if (was.gameId !== game.gameId) setShown(null);
    else if (day > was.day) setShown(day + 1); // the first day is Day 1
  }, [game.gameId, day]);

  useEffect(() => {
    if (shown === null) return;
    const timer = setTimeout(() => setShown(null), DAY_BANNER_MS);
    return () => clearTimeout(timer);
  }, [shown]);

  if (shown === null) return null;
  return (
    <div className="day-banner" data-testid="day-banner" role="status" key={shown} style={{ animationDuration: `${DAY_BANNER_MS}ms` }}>
      Day {shown}
    </div>
  );
}
