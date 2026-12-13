import { BUILD_CATEGORIES } from './buildCategories';
import { createContext, useCallback, useContext, useState, type ReactNode } from 'react';
import balance from '../sim/balance.json';
import type { BuildingKind, HouseOptions } from '../sim/map';

export type Tool =
  | { type: 'path' }
  | { type: 'plot' }
  | { type: 'plant' }
  | { type: 'remove' }
  /** `rot` is the turn the player has dialled in, in radians, clockwise on the map. */
  | { type: 'building'; kind: BuildingKind; rot: number; house?: HouseOptions };

const ROTATION_STEP = (balance.placement.rotationStep * Math.PI) / 180;

/** The tool turned by `steps` placement steps (negative is anticlockwise); only a building tool turns. */
export function rotatedTool(tool: Tool | null, steps: number): Tool | null {
  if (tool?.type !== 'building') return tool;
  const turn = (tool.rot + steps * ROTATION_STEP) % (2 * Math.PI);
  return { ...tool, rot: Math.round(turn * 1e6) / 1e6 };
}

export type Selection = { type: 'villager'; id: number } | { type: 'villagers'; ids: number[] } | { type: 'building'; id: number } | { type: 'node'; id: number } | null;

/** The villagers a selection holds: one, a boxed group, or none. */
export function selectedVillagerIds(sel: Selection): number[] {
  return sel?.type === 'villager' ? [sel.id] : sel?.type === 'villagers' ? sel.ids : [];
}

interface UiState {
  tool: Tool | null;
  setTool: (t: Tool | null) => void;
  /** Turns a building tool by this many steps (R/E is +1, Q is -1, Alt+wheel one per notch). */
  rotateTool: (steps: number) => void;
  selection: Selection;
  select: (s: Selection) => void;
  notice: string | null;
  notify: (msg: string | null) => void;
  /** The Build panel's open tab, kept here so it survives closing the panel. */
  buildCategory: string;
  setBuildCategory: (id: string) => void;
  /** Goes up with every message, even one repeated word for word. */
  notices: number;
}

const UiContext = createContext<UiState | null>(null);

export function UiProvider({ children }: { children: ReactNode }) {
  const [tool, setTool] = useState<Tool | null>(null);
  const [selection, select] = useState<Selection>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [notices, setNotices] = useState(0);
  const [buildCategory, setBuildCategory] = useState(BUILD_CATEGORIES[0].id);
  const rotateTool = useCallback((steps: number) => setTool((t) => rotatedTool(t, steps)), []);
  const notify = (msg: string | null) => {
    setNotice(msg);
    if (msg) setNotices((n) => n + 1);
  };
  return (
    <UiContext.Provider value={{ tool, setTool, rotateTool, selection, select, notice, notify, notices, buildCategory, setBuildCategory }}>{children}</UiContext.Provider>
  );
}

export function useUi(): UiState {
  const ui = useContext(UiContext);
  if (!ui) throw new Error('useUi must be used inside UiProvider');
  return ui;
}
