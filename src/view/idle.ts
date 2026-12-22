/** Runs `fn` in the browser's next idle moment, or within a fifth of a second if it never has one. */
export function whenIdle(fn: () => void): void {
  if (typeof requestIdleCallback === 'function') requestIdleCallback(() => fn(), { timeout: 200 });
  else setTimeout(fn, 0);
}
