import type { EvaluationCase, EvaluationPhase } from '../../../evaluation/index.ts';
import type { ReportCheckpoint } from '../../../evaluation/report/index.ts';

export interface ViewSnapshot {
  report: ReportCheckpoint;
  entries: readonly Readonly<EvaluationCase>[];
  path: string;
  finished: boolean;
  current?: { key: string; phase: EvaluationPhase };
  bundles?: ReadonlyMap<string, string>;
}
