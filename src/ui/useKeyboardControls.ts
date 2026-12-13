import { useEffect } from 'react';
import { useUi } from './uiState';
import { useGame } from './useGame';

/** True for a plain key press meant for the game: not typing in a form field, not a Ctrl/Alt/Cmd shortcut. */
export function isGameKey(e: KeyboardEvent, target: EventTarget | null = e.target): boolean {
  if (e.ctrlKey || e.metaKey || e.altKey) return false;
  const el = target as HTMLElement | null;
  return !(el && ['INPUT', 'SELECT', 'TEXTAREA'].includes(el.tagName));
}

export function useKeyboardControls(): void {
  const game = useGame();
  const { rotateTool } = useUi();
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (!isGameKey(e)) return;
      if (e.key === ' ') {
        e.preventDefault();
        if (!e.repeat) game.setSpeed(game.speed === 'paused' ? 'normal' : 'paused');
      } else if (e.key === 'z' || e.key === 'Z') game.setSpeed('normal');
      else if (e.key === 'x' || e.key === 'X') game.setSpeed('fast');
      else if (e.key === 'c' || e.key === 'C') game.setSpeed('fastest');
      else if (e.key === 'r' || e.key === 'R' || e.key === 'e' || e.key === 'E' || e.key === 'q' || e.key === 'Q') {
        // One turn per press, and none while a dialog covers the game.
        if (e.repeat || document.querySelector('.modal-backdrop')) return;
        rotateTool(e.key === 'q' || e.key === 'Q' ? -1 : 1);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [game, rotateTool]);
}
