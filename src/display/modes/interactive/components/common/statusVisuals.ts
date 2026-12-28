import type { EvaluationPhase } from '../../../../../evaluation/index.ts';
import type { Summary } from '../../../../../evaluation/report/index.ts';
import type { CaseState, RunState } from '../../features/run/types.ts';

import type { StatusStyle } from './types.ts';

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
