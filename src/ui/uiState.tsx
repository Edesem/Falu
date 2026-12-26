import type { FieldTool } from '../view/fieldDraft';
import { BUILD_CATEGORIES } from './buildCategories';
import { createContext, useCallback, useContext, useState, type ReactNode } from 'react';
import balance from '../sim/balance.json';
import type { BridgeSize } from '../sim/bridges';
import type { BuildingKind, HouseOptions } from '../sim/map';
import { nextBrushWidth, type PathDraft } from '../sim/pathBrush';
import { defaultPhoto, type PhotoSettings } from './photoSettings';

export type Tool =
  /** The path brush: painting unless `erase`; `draft` is what has been painted and rubbed out but not confirmed, and goes with the tool. */
  | { type: 'path'; erase?: boolean; draft?: PathDraft }
  | { type: 'plot' }
  | { type: 'plant' }
  | { type: 'remove' }
  /** Drawing fields, or cutting parts of them away; it carries the drawing until it is done. */
  | FieldTool
  /** `rot` is the turn the player has dialled in, in radians, clockwise on the map. */
  | { type: 'building'; kind: BuildingKind; rot: number; house?: HouseOptions; /** The id of the building being moved; unset when putting up a new one. */ moving?: number; /** The size chosen for a bridge. */ bridge?: BridgeSize; /** Where a tap stood the preview, waiting to be turned and placed. */ at?: { x: number; y: number } };

const ROTATION_STEP = (balance.placement.rotationStep * Math.PI) / 180;

/** The tool turned by `steps` placement steps (negative is anticlockwise); only a building tool turns. */
export function rotatedTool(tool: Tool | null, steps: number): Tool | null {
  if (tool?.type !== 'building') return tool;
  const turn = (tool.rot + steps * ROTATION_STEP) % (2 * Math.PI);
  return { ...tool, rot: Math.round(turn * 1e6) / 1e6 };
}

export type Selection = { type: 'villager'; id: number } | { type: 'villagers'; ids: number[] } | { type: 'building'; id: number } | { type: 'node'; id: number } | { type: 'place'; id: number } | null;

/** The villagers a selection holds: one, a boxed group, or none. */
export function selectedVillagerIds(sel: Selection): number[] {
  return sel?.type === 'villager' ? [sel.id] : sel?.type === 'villagers' ? sel.ids : [];
}

interface UiState {
  tool: Tool | null;
  setTool: (t: Tool | null) => void;
  /** Turns a building tool by this many steps (R/E is +1, Q is -1, Alt+wheel one per notch). */
  rotateTool: (steps: number) => void;
  /** How wide the path brush paints and rubs out, in world units; kept while the tool is away. */
  brushWidth: number;
  /** A brush `steps` sizes wider (negative is narrower). */
  resizeBrush: (steps: number) => void;
  selection: Selection;
  select: (s: Selection) => void;
  notice: string | null;
  notify: (msg: string | null) => void;
  /** The Build panel's open tab, kept here so it survives closing the panel. */
  buildCategory: string;
  setBuildCategory: (id: string) => void;
  /** The Village menu's open tab, kept the same way. */
  villageTab: string;
  setVillageTab: (id: string) => void;
  /** Goes up with every message, even one repeated word for word. */
  notices: number;
  /** Whether the goals strip is open; remembered between visits. */
  goalsOpen: boolean;
  setGoalsOpen: (open: boolean) => void;
  /** The `gameId` of the village whose instructions were closed; kept here so photo mode does not bring them back. */
  hintsClosedFor: number | null;
  closeHints: (gameId: number) => void;
  /** A request to move the camera to a map position; `n` goes up with each request so repeats count. */
  focus: { x: number; y: number; n: number; slide?: boolean } | null;
  /** Jumps the camera there, or slides it over a few frames with `slide`. */
  focusOn: (x: number, y: number, slide?: boolean) => void;
  /** The villager the camera is locked onto, or null. Each request is a new object, so letting go and asking again counts. */
  follow: { id: number } | null;
  /** Selects a villager and keeps the camera on them; null lets the camera go and leaves the selection. */
  followVillager: (id: number | null) => void;
  /** A request to open a dock panel by id (the Build menu's link to Know-how), and what in it the request is about; `n` goes up with each request. */
  panelRequest: { id: string; about?: string; n: number } | null;
  openPanel: (id: string, about?: string) => void;
  /** Photo mode's view-only previews, or null in play. */
  photo: PhotoSettings | null;
  setPhoto: (p: PhotoSettings | null) => void;
  /** Opens photo mode, or closes it when open. */
  togglePhoto: () => void;
  /** Whether every villager carries a name label above their head; remembered between visits. */
  showNames: boolean;
  toggleNames: () => void;
}

const NAMES_KEY = 'falu-show-names';
function readShowNames(): boolean {
  try {
    return localStorage.getItem(NAMES_KEY) !== '0';
  } catch {
    return true;
  }
}

const GOALS_KEY = 'falu-goals-open';
function readGoalsOpen(): boolean {
  try {
    return localStorage.getItem(GOALS_KEY) === '1';
  } catch {
    return false;
  }
}

const UiContext = createContext<UiState | null>(null);

export function UiProvider({ children }: { children: ReactNode }) {
  const [tool, setTool] = useState<Tool | null>(null);
  const [selection, setSelection] = useState<Selection>(null);
  const [follow, setFollow] = useState<UiState['follow']>(null);
  // Turning to something else lets go of whoever the camera was following.
  const select = useCallback((s: Selection) => {
    setSelection(s);
    setFollow((f) => (s?.type === 'villager' && s.id === f?.id ? f : null));
  }, []);
  const followVillager = useCallback((id: number | null) => {
    if (id !== null) setSelection({ type: 'villager', id });
    setFollow(id === null ? null : { id });
  }, []);
  const [notice, setNotice] = useState<string | null>(null);
  const [notices, setNotices] = useState(0);
  const [buildCategory, setBuildCategory] = useState(BUILD_CATEGORIES[0].id);
  const [villageTab, setVillageTab] = useState('growth');
  const [goalsOpen, setGoalsOpenState] = useState(readGoalsOpen);
  const [hintsClosedFor, closeHints] = useState<number | null>(null);
  const [focus, setFocus] = useState<UiState['focus']>(null);
  const setGoalsOpen = useCallback((open: boolean) => {
    setGoalsOpenState(open);
    try {
      localStorage.setItem(GOALS_KEY, open ? '1' : '0');
    } catch {
      // Storage may be unavailable; the strip just forgets.
    }
  }, []);
  const focusOn = useCallback((x: number, y: number, slide?: boolean) => {
    setFollow(null);
    setFocus((f) => ({ x, y, n: (f?.n ?? 0) + 1, slide }));
  }, []);
  const [panelRequest, setPanelRequest] = useState<UiState['panelRequest']>(null);
  const openPanel = useCallback((id: string, about?: string) => setPanelRequest((r) => ({ id, about, n: (r?.n ?? 0) + 1 })), []);
  const [photo, setPhoto] = useState<PhotoSettings | null>(null);
  const [showNames, setShowNames] = useState(readShowNames);
  const toggleNames = useCallback(() => {
    setShowNames((on) => {
      try {
        localStorage.setItem(NAMES_KEY, on ? '0' : '1');
      } catch {
        // Private browsing: the choice just lasts for this visit.
      }
      return !on;
    });
  }, []);
  // Entering puts the build tool and the selection away: the view's clicks must not act on a village the player cannot see.
  const togglePhoto = useCallback(() => {
    setPhoto((p) => (p ? null : defaultPhoto()));
    setTool(null);
    select(null);
  }, [select]);
  const [brushWidth, setBrushWidth] = useState(balance.paths.width);
  const resizeBrush = useCallback((steps: number) => setBrushWidth((w) => nextBrushWidth(w, steps)), []);
  const rotateTool = useCallback((steps: number) => setTool((t) => rotatedTool(t, steps)), []);
  const notify = (msg: string | null) => {
    setNotice(msg);
    if (msg) setNotices((n) => n + 1);
  };
  return (
    <UiContext.Provider value={{ tool, setTool, rotateTool, brushWidth, resizeBrush, selection, select, notice, notify, notices, buildCategory, setBuildCategory, villageTab, setVillageTab, goalsOpen, setGoalsOpen, hintsClosedFor, closeHints, focus, focusOn, follow, followVillager, panelRequest, openPanel, photo, setPhoto, togglePhoto, showNames, toggleNames }}>{children}</UiContext.Provider>
  );
}

export function useUi(): UiState {
  const ui = useContext(UiContext);
  if (!ui) throw new Error('useUi must be used inside UiProvider');
  return ui;
}
