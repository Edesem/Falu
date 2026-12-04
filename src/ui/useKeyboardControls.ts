import { useEffect } from 'react';
import { useGame } from './useGame';

/** True for a plain key press meant for the game: not typing in a form field, not a Ctrl/Alt/Cmd shortcut. */
export function isGameKey(e: KeyboardEvent, target: EventTarget | null = e.target): boolean {
  if (e.ctrlKey || e.metaKey || e.altKey) return false;
  const el = target as HTMLElement | null;
  return !(el && ['INPUT', 'SELECT', 'TEXTAREA'].includes(el.tagName));
}

export function useKeyboardControls(): void {
  const game = useGame();
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (!isGameKey(e)) return;
      if (e.key === ' ') {
        e.preventDefault();
        if (!e.repeat) game.setSpeed(game.speed === 'paused' ? 'normal' : 'paused');
      } else if (e.key === '1') game.setSpeed('normal');
      else if (e.key === '2') game.setSpeed('fast');
      else if (e.key === '3') game.setSpeed('fastest');
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [game]);
}
