import { useEffect, useRef, useState, type ReactNode } from 'react';
import { BuildMenu } from './BuildMenu';
import { FamilyRoster } from './FamilyRoster';
import { FestivalPanel } from './FestivalPanel';
import { JobBoard } from './JobBoard';
import { KnowHow } from './KnowHow';
import { useUi } from './uiState';
import { isGameKey } from './useKeyboardControls';
import { VillageLog } from './VillageLog';
import { VillagePanel } from './VillagePanel';

type PanelId = 'build' | 'jobs' | 'festival' | 'village' | 'families' | 'log' | 'knowhow';

const PANELS: { id: PanelId; label: string; icon: string; key: string; render: () => ReactNode }[] = [
  { id: 'build', label: 'Build', icon: '🔨', key: '1', render: () => <BuildMenu /> },
  { id: 'jobs', label: 'Jobs', icon: '⚒', key: '2', render: () => <JobBoard /> },
  { id: 'festival', label: 'Festival', icon: '🎻', key: '3', render: () => <FestivalPanel /> },
  { id: 'village', label: 'Village', icon: '⛪', key: '4', render: () => <VillagePanel /> },
  { id: 'families', label: 'Families', icon: '👪', key: '5', render: () => <FamilyRoster /> },
  { id: 'log', label: 'News', icon: '📜', key: '6', render: () => <VillageLog /> },
  { id: 'knowhow', label: 'Know-how', icon: '📚', key: '7', render: () => <KnowHow /> },
];

/**
 * The bottom toolbar, as in Cities: Skylines or SimCity: one row of buttons, each opening
 * a single panel above it, so only the village fills the screen until the player asks for more.
 */
export function Dock() {
  const { setTool, panelRequest } = useUi();
  const [open, setOpenState] = useState<PanelId | null>(null);
  const setOpen = (next: PanelId | null) => {
    // Leaving the build panel puts the building tool away, so nothing is placed by surprise.
    if (open === 'build' && next !== 'build') setTool(null);
    setOpenState(next);
  };
  // A request from elsewhere (the Build menu's link to Know-how) opens that panel.
  const handled = useRef(panelRequest?.n ?? 0);
  useEffect(() => {
    if (!panelRequest || panelRequest.n === handled.current) return;
    handled.current = panelRequest.n;
    const target = PANELS.find((p) => p.id === panelRequest.id);
    if (target) setOpen(target.id);
  });
  const toggle = (id: PanelId) => setOpen(open === id ? null : id);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      // A held key repeats; and while a dialog is up, the panels behind it stay as they are.
      if (!isGameKey(e) || e.repeat || document.querySelector('.modal-backdrop')) return;
      if (e.key === 'Escape') return setOpen(null);
      const panel = PANELS.find((p) => p.key === e.key.toLowerCase());
      if (panel) toggle(panel.id);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  });

  const current = PANELS.find((p) => p.id === open);
  return (
    <div className="dock-area">
      {current && (
        <div className={`dock-panel ${current.id}-panel`} key={current.id}>
          <button className="small close" aria-label="Close panel" onClick={() => setOpen(null)}>
            ✕
          </button>
          {current.render()}
        </div>
      )}
      <nav className="dock" role="toolbar" aria-label="Village tools">
        {PANELS.map((p) => (
          <button
            key={p.id}
            aria-pressed={open === p.id}
            title={`${p.label} (${p.key})`}
            onClick={() => toggle(p.id)}
          >
            <span className="dock-icon" aria-hidden="true">
              {p.icon}
            </span>
            {p.label}
            <kbd aria-hidden="true">{p.key}</kbd>
          </button>
        ))}
      </nav>
    </div>
  );
}
