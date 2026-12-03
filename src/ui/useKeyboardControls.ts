import { useEffect } from 'react';
import { useGame } from './useGame';

export function useKeyboardControls(): void {
  const game = useGame();
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      if (target && ['INPUT', 'SELECT', 'TEXTAREA'].includes(target.tagName)) return;
      if (e.key === ' ') {
        e.preventDefault();
        game.setSpeed(game.speed === 'paused' ? 'normal' : 'paused');
      } else if (e.key === '1') game.setSpeed('normal');
      else if (e.key === '2') game.setSpeed('fast');
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [game]);
}
