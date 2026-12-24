import { useEffect, useRef } from 'react';
import { exploredFraction } from '../sim/fog';
import { turnKey } from '../sim/map';
import { MINIMAP_SCALE, renderMinimap } from './minimapRender';
import { isKnown, placeDef, placeMark } from '../sim/places';
import { MinimizeButton, MinimizedBar, useMinimized } from './Minimized';
import { useUi } from './uiState';
import { useGame } from './useGame';

/** The whole map in the bottom right corner: black where the fog still lies, a rough sketch of the land elsewhere. */
export function Minimap() {
  const game = useGame();
  const { focusOn, select } = useUi();
  const canvas = useRef<HTMLCanvasElement>(null);
  const s = game.state;
  const [minimized, setMinimized] = useMinimized('map');
  // Redraw when the day turns or something changes on the map, not on every frame of villagers walking.
  const key = [game.gameId, s.day, s.buildings.reduce((t, b) => t + b.id, 0), turnKey(s.buildings), s.nodes.reduce((t, n) => t + n.id, 0), s.map.paths.length, s.map.paths.reduce((t, p) => t + Math.floor(p.built ?? 0), 0), Math.round(exploredFraction(s) * 1e4)].join(':');
  useEffect(() => {
    const ctx = canvas.current?.getContext('2d');
    if (!ctx) return; // no canvas support (tests)
    const img = renderMinimap(game.state);
    ctx.putImageData(new ImageData(new Uint8ClampedArray(img.data), img.width, img.height), 0, 0);
  }, [key, game, minimized]);
  const img = { w: Math.ceil(s.map.width * MINIMAP_SCALE), h: Math.ceil(s.map.height * MINIMAP_SCALE) };
  const goTo = (x: number, y: number) => focusOn(Math.min(s.map.width, Math.max(0, x)), Math.min(s.map.height, Math.max(0, y)));
  if (minimized) {
    return (
      <MinimizedBar label="map" className="map-min" onClick={() => setMinimized(false)}>
        Map
      </MinimizedBar>
    );
  }
  return (
    <div className="minimap-frame">
      <canvas
        ref={canvas}
        className="minimap"
        width={img.w}
        height={img.h}
        role="img"
        aria-label="Map of the explored land"
        onClick={(e) => {
          const r = e.currentTarget.getBoundingClientRect();
          goTo(((e.clientX - r.left) / r.width) * s.map.width, ((e.clientY - r.top) / r.height) * s.map.height);
        }}
      />
      <MinimizeButton label="map" onClick={() => setMinimized(true)} />
      {s.places.filter(isKnown).map((p) => {
        const mark = placeMark(p);
        const name = p.seenOn === undefined ? 'A rumour' : (placeDef(p.kind)?.name ?? '');
        return (
          <button
            key={p.id}
            className={`map-place${mark === '!' ? ' found' : mark ? '' : ' visited'}`}
            data-testid={`map-place-${p.id}`}
            style={{ left: `${(p.x / s.map.width) * 100}%`, top: `${(p.y / s.map.height) * 100}%` }}
            title={name}
            aria-label={`${name}: show`}
            onClick={() => {
              goTo(p.x, p.y);
              select({ type: 'place', id: p.id });
            }}
          >
            {mark}
          </button>
        );
      })}
      {/* After the places, so their larger marks never hide a village. */}
      {s.neighbours.map((n) =>
        n.foundOn === undefined ? null : (
          <button
            key={n.name}
            className="map-village"
            style={{ left: `${(n.x / s.map.width) * 100}%`, top: `${(n.y / s.map.height) * 100}%` }}
            title={n.name}
            aria-label={`${n.name}: show`}
            onClick={() => goTo(n.x, n.y)}
          />
        ),
      )}
    </div>
  );
}
