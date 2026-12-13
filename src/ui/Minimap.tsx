import { useEffect, useRef } from 'react';
import { exploredFraction } from '../sim/fog';
import { MINIMAP_SCALE, renderMinimap } from './minimapRender';
import { useGame } from './useGame';

/** The whole map in the bottom right corner: black where the fog still lies, a rough sketch of the land elsewhere. */
export function Minimap() {
  const game = useGame();
  const canvas = useRef<HTMLCanvasElement>(null);
  const s = game.state;
  // Redraw when the day turns or something changes on the map, not on every frame of villagers walking.
  const key = [game.gameId, s.day, s.buildings.reduce((t, b) => t + b.id, 0), s.nodes.reduce((t, n) => t + n.id, 0), s.map.paths.length, Math.round(exploredFraction(s) * 1e4)].join(':');
  useEffect(() => {
    const ctx = canvas.current?.getContext('2d');
    if (!ctx) return; // no canvas support (tests)
    const img = renderMinimap(game.state);
    ctx.putImageData(new ImageData(new Uint8ClampedArray(img.data), img.width, img.height), 0, 0);
  }, [key, game]);
  const img = { w: Math.ceil(s.map.width * MINIMAP_SCALE), h: Math.ceil(s.map.height * MINIMAP_SCALE) };
  return (
    <canvas
      ref={canvas}
      className="minimap"
      width={img.w}
      height={img.h}
      role="img"
      aria-label="Map of the explored land"
    />
  );
}
