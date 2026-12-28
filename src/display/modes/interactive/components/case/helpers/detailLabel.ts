import type { CaseResult, EvaluationPhase } from '../../../../../../evaluation/index.ts';
import { criteriaMet } from '../../../features/run/helpers/criteriaMet.ts';
import type { CaseState } from '../../../features/run/types.ts';

import { phaseLabel } from '../../common/statusVisuals.ts';

export function detailLabel(
  state: CaseState,
  result: CaseResult | undefined,
  phase: EvaluationPhase | undefined,
): string {
  const met = criteriaMet(result);
  if (met) return `${met.met} of ${met.total} criteria met`;
  if (state === 'error') return `unscored · ${result?.error_stage ?? 'execution'} stage`;
  if (state === 'running') return phaseLabel(phase);
  if (state === 'pending') return 'queued';
  return state === 'not-run' ? 'the run stopped before this case' : '';
}
