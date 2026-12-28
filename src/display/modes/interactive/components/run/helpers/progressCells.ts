/** Completed cases only: no token, time or partial-case progress is inferred. */
export function progressCells(
  done: number,
  total: number,
  width: number,
): { filled: number; empty: number } {
  const cells = Math.max(0, Math.floor(width));
  if (!total) return { filled: 0, empty: cells };
  const filled = Math.min(cells, Math.floor((cells * Math.min(done, total)) / total));
  return { filled, empty: cells - filled };
}
