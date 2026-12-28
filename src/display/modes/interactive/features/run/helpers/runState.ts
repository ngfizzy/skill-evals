import type { RunState } from '../types.ts';

export function runState(
  finished: boolean,
  interrupted: boolean | undefined,
  finishedAt: string | undefined,
  pending: number,
): RunState {
  if (!finished) return 'running';
  if (interrupted) return 'interrupted';
  if (!finishedAt || pending) return 'incomplete';
  return 'finished';
}
