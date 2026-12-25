import { useEffect } from 'react';
import balance from '../sim/balance.json';
import { draftIsEmpty } from '../sim/pathBrush';
import { isGameKey } from './useKeyboardControls';
import { useUi } from './uiState';
import { useGame } from './useGame';

const B = balance.paths.brush;

/** The path brush's own controls, up while the tool is in hand: paint or erase, the brush size, and confirming the draft. */
export function PathBrushBar() {
  const game = useGame();
  const { tool, setTool, brushWidth, resizeBrush, notify } = useUi();
  const brush = tool?.type === 'path' ? tool : null;
  const draft = brush?.draft;
  const pending = !!draft && !draftIsEmpty(draft);

  const confirm = () => {
    if (!brush || !draft || !pending) return;
    const refusal = game.dispatch({ type: 'buildPaths', ...draft });
    if (refusal) return notify(refusal);
    setTool({ ...brush, draft: undefined });
    const unpaved = draft.strokes.length > 0 && !game.state.villagers.some((v) => v.job === 'builder');
    notify(unpaved ? 'Marked out. Give someone the builder job to pave it.' : null);
  };

  useEffect(() => {
    if (!brush) return;
    const onKey = (e: KeyboardEvent) => {
      // While a dialog is up, the village behind it stays as it is.
      if (!isGameKey(e) || document.querySelector('.modal-backdrop')) return;
      if (e.key === '[') resizeBrush(-1);
      else if (e.key === ']') resizeBrush(1);
      // Enter on a button presses that button.
      else if (e.key === 'Enter' && !e.repeat && !(e.target as HTMLElement).closest?.('button')) confirm();
    };
    // The first Esc only clears the draft. It is caught before the Build panel, which would close and put the brush away.
    const onEsc = (e: KeyboardEvent) => {
      if (e.key !== 'Escape' || !pending || !isGameKey(e) || document.querySelector('.modal-backdrop')) return;
      e.stopImmediatePropagation();
      if (!e.repeat) setTool({ type: 'path', erase: brush.erase });
    };
    window.addEventListener('keydown', onKey);
    window.addEventListener('keydown', onEsc, { capture: true });
    return () => {
      window.removeEventListener('keydown', onKey);
      window.removeEventListener('keydown', onEsc, { capture: true });
    };
  });

  // The tool outlives the village on screen: leaving this one must not carry its draft into the next.
  useEffect(() => () => setTool(null), [game.gameId, setTool]);

  if (!brush) return null;
  return (
    <div className="panel brush-bar" role="toolbar" aria-label="Path brush">
      <button aria-pressed={!brush.erase} onClick={() => setTool({ ...brush, erase: false })}>
        Paint
      </button>
      <button aria-pressed={!!brush.erase} onClick={() => setTool({ ...brush, erase: true })}>
        Erase
      </button>
      <span className="brush-size">
        <button aria-label="Smaller brush" disabled={brushWidth <= B.min} onClick={() => resizeBrush(-1)}>
          −
        </button>
        <span>Brush {Math.round((brushWidth - B.min) / B.step) + 1}</span>
        <button aria-label="Bigger brush" disabled={brushWidth >= B.max} onClick={() => resizeBrush(1)}>
          +
        </button>
      </span>
      <button disabled={!pending} onClick={() => setTool({ type: 'path', erase: brush.erase })}>
        Clear
      </button>
      <button className="brush-confirm" disabled={!pending} onClick={confirm}>
        Confirm
      </button>
    </div>
  );
}
