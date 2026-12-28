import type { ReactNode } from 'react';

import type {
  CaseResult,
  EvaluationCase,
  EvaluationPhase,
} from '../../../../../evaluation/index.ts';
import type { CaseState } from '../../features/run/types.ts';

import { ErrorVerdict } from './ErrorVerdict.tsx';
import { GradedVerdict } from './GradedVerdict.tsx';
import { PendingVerdict } from './PendingVerdict.tsx';

export function VerdictBody({
  entry,
  result,
  state,
  phase,
}: {
  entry: EvaluationCase;
  result?: CaseResult | undefined;
  state: CaseState;
  phase?: EvaluationPhase | undefined;
}): ReactNode {
  if (!result) return <PendingVerdict criteria={entry.criteria} state={state} phase={phase} />;
  if (result.status === 'error') return <ErrorVerdict result={result} />;

  return <GradedVerdict result={result} />;
}
