/** The loaves a feast puts on the table (and eats) with the feast points they add; nothing when there are none. */
export function BreadLine({ bread = 0, points = 0 }: { bread?: number; points?: number }) {
  const loaves = Math.round(bread);
  if (loaves <= 0) return null;
  return (
    <p className="muted" data-testid="festival-bread">
      Bread on the table: {loaves} {loaves === 1 ? 'loaf' : 'loaves'} (+{Math.round(points)} feast points)
    </p>
  );
}
