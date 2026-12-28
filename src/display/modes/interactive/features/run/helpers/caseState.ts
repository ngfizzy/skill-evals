import type { CaseResult } from '../../../../../../evaluation/index.ts';

import type { CaseState } from '../types.ts';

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
