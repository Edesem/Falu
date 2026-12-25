import { useEffect } from 'react';
import balance from '../sim/balance.json';
import { draftIsEmpty } from '../sim/pathBrush';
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
      const at = e.target as HTMLElement | null;
      if (e.ctrlKey || e.metaKey || at?.closest?.('input, textarea, select, button')) return;
      if (e.key === '[') resizeBrush(-1);
      else if (e.key === ']') resizeBrush(1);
      else if (e.key === 'Enter') confirm();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  });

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
