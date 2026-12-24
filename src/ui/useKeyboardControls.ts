import { useEffect } from 'react';
import { useUi } from './uiState';
import { useGame } from './useGame';

/** Whether the "use a computer" note covers the game, which then takes no keys. */
export function underPhoneNote(): boolean {
  return typeof document !== 'undefined' && !!document.querySelector('.phone-screen');
}

/** True for a plain key press meant for the game: not typing in a form field, not a Ctrl/Alt/Cmd shortcut, not under the phone note. */
export function isGameKey(e: KeyboardEvent, target: EventTarget | null = e.target): boolean {
  if (e.ctrlKey || e.metaKey || e.altKey || underPhoneNote()) return false;
  const el = target as HTMLElement | null;
  return !(el && ['INPUT', 'SELECT', 'TEXTAREA'].includes(el.tagName));
}

export function useKeyboardControls(): void {
  const game = useGame();
  const { rotateTool, togglePhoto, photo, setPhoto, toggleNames } = useUi();
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (underPhoneNote()) return;
      // The photo panel's slider and checkbox keep focus, and must not trap the way out.
      if (photo && !e.ctrlKey && !e.metaKey && !e.altKey && (e.key === 'Escape' || e.key === 'p' || e.key === 'P')) {
        if (!e.repeat) setPhoto(null);
        return;
      }
      if (!isGameKey(e)) return;
      if (e.key === ' ') {
        e.preventDefault();
        if (!e.repeat) game.setSpeed(game.speed === 'paused' ? 'normal' : 'paused');
      } else if (e.key === 'p' || e.key === 'P') {
        if (e.repeat || document.querySelector('.modal-backdrop')) return;
        togglePhoto();
      } else if (e.key === 'h' || e.key === 'H') {
        if (e.repeat || document.querySelector('.modal-backdrop')) return;
        toggleNames();
      } else if (e.key === 'r' || e.key === 'R' || e.key === 'e' || e.key === 'E' || e.key === 'q' || e.key === 'Q') {
        // One turn per press, and none while a dialog covers the game.
        if (e.repeat || document.querySelector('.modal-backdrop')) return;
        rotateTool(e.key === 'q' || e.key === 'Q' ? -1 : 1);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [game, rotateTool, togglePhoto, photo, setPhoto, toggleNames]);
}
