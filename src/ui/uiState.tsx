import { createContext, useContext, useState, type ReactNode } from 'react';
import type { BuildingKind, HouseOptions } from '../sim/map';

export type Tool =
  | { type: 'street' }
  | { type: 'plot' }
  | { type: 'building'; kind: BuildingKind; house?: HouseOptions };

export type Selection = { type: 'villager'; id: number } | { type: 'building'; id: number } | null;

interface UiState {
  tool: Tool | null;
  setTool: (t: Tool | null) => void;
  selection: Selection;
  select: (s: Selection) => void;
  notice: string | null;
  notify: (msg: string | null) => void;
}

const UiContext = createContext<UiState | null>(null);

export function UiProvider({ children }: { children: ReactNode }) {
  const [tool, setTool] = useState<Tool | null>(null);
  const [selection, select] = useState<Selection>(null);
  const [notice, notify] = useState<string | null>(null);
  return (
    <UiContext.Provider value={{ tool, setTool, selection, select, notice, notify }}>{children}</UiContext.Provider>
  );
}

export function useUi(): UiState {
  const ui = useContext(UiContext);
  if (!ui) throw new Error('useUi must be used inside UiProvider');
  return ui;
}
