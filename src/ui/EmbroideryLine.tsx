/** The embroidery a festival puts on show (it stays in store) with the decoration points it adds; nothing when there is none. */
export function EmbroideryLine({ pieces = 0, points = 0 }: { pieces?: number; points?: number }) {
  if (pieces <= 0) return null;
  return (
    <p className="muted" data-testid="festival-embroidery">
      Embroidery on show from the stores: {pieces} {pieces === 1 ? 'piece' : 'pieces'} (+{Math.round(points)} decoration points)
    </p>
  );
}
