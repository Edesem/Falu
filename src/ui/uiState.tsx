import { createContext, useContext, useState, type ReactNode } from 'react';
import type { BuildingKind, HouseOptions } from '../sim/map';

export type Tool =
  | { type: 'street' }
  | { type: 'plot' }
  | { type: 'building'; kind: BuildingKind; house?: HouseOptions };

export type Selection = { type: 'villager'; id: number } | { type: 'building'; id: number } | { type: 'node'; id: number } | null;

interface UiState {
  tool: Tool | null;
  setTool: (t: Tool | null) => void;
  selection: Selection;
  select: (s: Selection) => void;
  notice: string | null;
  notify: (msg: string | null) => void;
  /** Goes up with every message, even one repeated word for word. */
  notices: number;
}

const UiContext = createContext<UiState | null>(null);

export function UiProvider({ children }: { children: ReactNode }) {
  const [tool, setTool] = useState<Tool | null>(null);
  const [selection, select] = useState<Selection>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [notices, setNotices] = useState(0);
  const notify = (msg: string | null) => {
    setNotice(msg);
    if (msg) setNotices((n) => n + 1);
  };
  return (
    <UiContext.Provider value={{ tool, setTool, selection, select, notice, notify, notices }}>{children}</UiContext.Provider>
  );
}

export function useUi(): UiState {
  const ui = useContext(UiContext);
  if (!ui) throw new Error('useUi must be used inside UiProvider');
  return ui;
}
