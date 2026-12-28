import type { CaseResult, EvaluationPhase } from '../../../evaluation/index.ts';
import type { Summary } from '../../../evaluation/report/index.ts';

import type { Tone } from './common/theme/theme.ts';

/** Presentation-only state names. They never feed grading, reports or exit codes. */
export type CaseState = 'passed' | 'failed' | 'error' | 'running' | 'pending' | 'not-run';
export type RunState = 'running' | 'finished' | 'interrupted' | 'incomplete';

export interface StatusStyle {
  icon: string;
  label: string;
  tone: Tone;
}

// Every icon is paired with a word so neither color nor symbol carries meaning alone.
// Glyphs are single-width in common terminal fonts; emoji-presentation symbols are avoided.
export const CASE_STATUS: Record<CaseState, StatusStyle> = {
  passed: { icon: '✓', label: 'PASSED', tone: 'pass' },
  failed: { icon: '✗', label: 'FAILED', tone: 'fail' },
  error: { icon: '▲', label: 'ERROR', tone: 'error' },
  running: { icon: '◐', label: 'RUNNING', tone: 'accent' },
  pending: { icon: '○', label: 'PENDING', tone: 'muted' },
  'not-run': { icon: '◌', label: 'NOT RUN', tone: 'muted' },
};

export function caseState(
  key: string,
  result: CaseResult | undefined,
  current: { key: string } | undefined,
  finished: boolean,
): CaseState {
  if (result) return result.status;
  if (finished) return 'not-run';
  return current?.key === key ? 'running' : 'pending';
}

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

export function runStatus(
  state: RunState,
  summary: Pick<Summary, 'failed' | 'errors'>,
): StatusStyle {
  switch (state) {
    case 'running':
      return { icon: '◐', label: 'RUNNING', tone: 'accent' };
    case 'interrupted':
      return { icon: '■', label: 'INTERRUPTED', tone: 'error' };
    case 'incomplete':
      return { icon: '◌', label: 'INCOMPLETE', tone: 'error' };
    case 'finished':
      return {
        icon: '●',
        label: 'FINISHED',
        tone: summary.errors ? 'error' : summary.failed ? 'fail' : 'pass',
      };
  }
}

export function phaseLabel(phase: EvaluationPhase | undefined): string {
  return phase === 'judge' ? 'grader reviewing' : 'operator responding';
}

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

export function formatElapsed(seconds: number): string {
  const value = Math.max(0, Math.floor(seconds));
  if (value < 60) return `${value}s`;
  const minutes = Math.floor(value / 60);
  if (minutes < 60) return `${minutes}m ${String(value % 60).padStart(2, '0')}s`;
  return `${Math.floor(minutes / 60)}h ${String(minutes % 60).padStart(2, '0')}m`;
}

export function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / 1024 / 1024).toFixed(1)} MB`;
}

export function criteriaMet(
  result: CaseResult | undefined,
): { met: number; total: number } | undefined {
  if (!result?.assertions || result.status === 'error') return undefined;
  return {
    met: result.assertions.filter((item) => item.passed).length,
    total: result.assertions.length,
  };
}
