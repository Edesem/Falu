import { useEffect, useRef, useState, type ReactNode } from 'react';
import { upcomingFestivals } from '../sim/festival';
import { BuildMenu } from './BuildMenu';
import { FamilyRoster } from './FamilyRoster';
import { FestivalPanel } from './FestivalPanel';
import { JobBoard } from './JobBoard';
import { Icon, type IconName } from './icons';
import { KnowHow } from './KnowHow';
import { FieldBar } from './FieldBar';
import { MoveBar } from './MoveBar';
import { RegionPanel } from './RegionPanel';
import { useAudio } from './audio';
import { useUi } from './uiState';
import { isGameKey } from './useKeyboardControls';
import { VillageLog } from './VillageLog';
import { VillagePanel } from './VillagePanel';
import { useGame } from './useGame';
import { fmt } from './labels';
import { useKeptState } from './useKeptState';

type PanelId = 'build' | 'jobs' | 'festival' | 'village' | 'families' | 'log' | 'knowhow' | 'region';

/** `main` buttons are what the player reaches for all day; the rest sit apart and quieter. */
const PANELS: { id: PanelId; label: string; icon: IconName; key: string; main: boolean; hint?: string; render: (about?: string) => ReactNode }[] = [
  { id: 'build', label: 'Build', icon: 'build', key: '1', main: true, render: () => <BuildMenu /> },
  { id: 'jobs', label: 'Jobs', icon: 'jobs', key: '2', main: true, render: () => <JobBoard /> },
  { id: 'festival', label: 'Festival', icon: 'festival', key: '3', main: true, render: () => <FestivalPanel /> },
  { id: 'village', label: 'Village', icon: 'village', key: '4', main: false, render: () => <VillagePanel /> },
  { id: 'families', label: 'Families', icon: 'families', key: '5', main: false, render: () => <FamilyRoster /> },
  { id: 'log', label: 'News', icon: 'news', key: '6', main: false, render: () => <VillageLog /> },
  {
    id: 'knowhow', label: 'Know-how', icon: 'knowhow', key: '7', main: false,
    hint: 'Renown comes from festivals and finished goals. Spend it here on new skills and buildings.',
    render: (about) => <KnowHow about={about} />,
  },
  { id: 'region', label: 'Region', icon: 'signpost', key: '8', main: false, render: () => <RegionPanel /> },
];

/**
 * The bottom toolbar, as in Cities: Skylines or SimCity: one row of buttons, each opening
 * a single panel above it, so only the village fills the screen until the player asks for more.
 */
export function Dock() {
  const { setTool, panelRequest } = useUi();
  const { state } = useGame();
  const audio = useAudio()?.audio;
  const nextFestival = state.festival.next ? state.festival.next.day - state.day : upcomingFestivals(state, 1)[0]?.daysLeft;
  const [open, setOpenState] = useState<PanelId | null>(null);
  useKeptState('panel', open, (saved) => setOpenState(PANELS.find((p) => p.id === saved)?.id ?? null));
  /** What a request from elsewhere was about; opening a panel by hand forgets it. */
  const [about, setAbout] = useState<{ what?: string; n: number } | null>(null);
  const setOpen = (next: PanelId | null, from: typeof about = null) => {
    // Leaving the build panel puts the building tool away, so nothing is placed by surprise.
    if (open === 'build' && next !== 'build') setTool(null);
    setOpenState(next);
    setAbout(from);
  };
  // A request from elsewhere (the Build menu's link to Know-how) opens that panel.
  const handled = useRef(panelRequest?.n ?? 0);
  useEffect(() => {
    if (!panelRequest || panelRequest.n === handled.current) return;
    handled.current = panelRequest.n;
    const target = PANELS.find((p) => p.id === panelRequest.id);
    if (target) setOpen(target.id, { what: panelRequest.about, n: panelRequest.n });
  });
  const toggle = (id: PanelId) => setOpen(open === id ? null : id);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      // A held key repeats; and while a dialog is up, the panels behind it stay as they are.
      if (!isGameKey(e) || e.repeat || document.querySelector('.modal-backdrop')) return;
      if (e.key === 'Escape') {
        // Something on the map took it first: a drawing being dropped keeps its tool.
        if (e.defaultPrevented) return;
        if (open) audio?.tap('close');
        return setOpen(null);
      }
      const panel = PANELS.find((p) => p.key === e.key.toLowerCase());
      if (!panel) return;
      // The keys sound like the buttons they stand for (see `clickSounds.ts`).
      audio?.tap(open === panel.id ? 'close' : 'hotbar');
      toggle(panel.id);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  });

  const current = PANELS.find((p) => p.id === open);
  return (
    <div className="dock-area">
      <MoveBar />
      <FieldBar />
      {current && (
        <div className={`dock-panel ${current.id}-panel`} key={`${current.id} ${about?.n ?? ''}`}>
          <button className="small close" aria-label="Close panel" onClick={() => setOpen(null)}>
            <Icon name="close" />
          </button>
          {current.render(about?.what)}
        </div>
      )}
      <nav className="dock" role="toolbar" aria-label="Village tools">
        {[true, false].map((main) => (
          <div key={String(main)} className={main ? 'dock-group main' : 'dock-group'}>
            {PANELS.filter((p) => p.main === main).map((p) => (
              <button
                key={p.id}
                aria-pressed={open === p.id}
                // A villager being dragged opens the job board by holding them over its button.
                data-drop-open={p.id === 'jobs' ? true : undefined}
                title={`${p.hint ? `${p.label} (${p.key}). ${p.hint}` : `${p.label} (${p.key})`}`}
                onClick={() => toggle(p.id)}
              >
                <Icon name={p.icon} size={main ? 22 : 18} />
                <span className="dock-label">{p.label}</span>
                <kbd aria-hidden="true">{p.key}</kbd>
                {p.id === 'festival' && nextFestival !== undefined && nextFestival >= 0 && nextFestival <= 20 && (
                  <span className="badge" data-testid="badge-festival">
                    {nextFestival === 0 ? 'today' : `${nextFestival}d`}
                  </span>
                )}
                {p.id === 'region' && state.regional?.ask && (
                  <span className="badge" data-testid="badge-region">
                    !
                  </span>
                )}
                {p.id === 'knowhow' && (
                  <span className="badge renown" data-testid="renown">
                    <Icon name="star" size={11} /> {fmt(state.renown)}
                  </span>
                )}
              </button>
            ))}
          </div>
        ))}
      </nav>
    </div>
  );
}
