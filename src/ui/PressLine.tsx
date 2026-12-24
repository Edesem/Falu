export function PressLine({ points }: { points?: number }) {
  return points ? <p className="muted">New must from the press house: +{points}</p> : null;
}
