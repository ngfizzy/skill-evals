import type { CatalogInput, CatalogSelection } from '../catalog/index.ts';
import type { ReportCheckpoint, ReportWriter } from './report/index.ts';

import type { CaseResult, EvaluationCase } from './common/schemas.ts';
import type { Judge } from './judge/judge.ts';
import type { Operator } from './operator/operator.ts';
import type { EvaluationOrchestrator } from './orchestrator.ts';

export interface EvaluationRequest {
  catalog: CatalogInput;
  selection: CatalogSelection;
  context: 'full' | 'focused';
  model: string;
  effort: string;
  judgeModel?: string;
  judgeEffort: string;
  timeout: number;
  output?: string;
}

export type EvaluationPhase = 'candidate' | 'judge';

export interface PreparedCase {
  entry: Readonly<EvaluationCase>;
  bundle: string;
  contextMetadata: Required<Pick<CaseResult, 'context_mode' | 'context_bytes'>>;
}

export interface EvaluationRoles {
  operator: Pick<Operator, 'respond'>;
  judge: Pick<Judge, 'judge'>;
}

export interface EvaluateOptions {
  signal?: AbortSignal;
  onPhase?: (phase: EvaluationPhase) => void;
}

export interface EvaluationCallbacks {
  onPhase: (entry: Readonly<EvaluationCase>, phase: EvaluationPhase) => void;
  onCaseSaved: (result: Readonly<CaseResult>, checkpoint: ReportCheckpoint) => void;
}

export interface EvaluationRunnerDependencies extends EvaluationCallbacks {
  orchestrator: Pick<EvaluationOrchestrator, 'evaluate'>;
  writer: Pick<ReportWriter, 'write'>;
}

export interface EvaluationRunOptions {
  cases: readonly PreparedCase[];
  initialCheckpoint: ReportCheckpoint;
  signal: AbortSignal;
}
