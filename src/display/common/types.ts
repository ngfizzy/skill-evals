import type { CaseResult, EvaluationCase, EvaluationPhase } from '../../evaluation/index.ts';
import type { ReportCheckpoint } from '../../evaluation/report/index.ts';

export interface RunDisplay {
  phase(entry: Readonly<EvaluationCase>, phase: EvaluationPhase): void;
  caseSaved(result: Readonly<CaseResult>, checkpoint: ReportCheckpoint): void;
  finish(finalCheckpoint: ReportCheckpoint): void | Promise<void>;
  dispose(): void | Promise<void>;
}

export interface DisplayOptions {
  ui: 'auto' | 'interactive' | 'plain';
  color: 'auto' | 'always' | 'never';
  progress: 'auto' | 'plain' | 'none';
  width?: number;
  fullInput: boolean;
}

export interface DisplayInput {
  initialCheckpoint: ReportCheckpoint;
  entries: readonly Readonly<EvaluationCase>[];
  path: string;
  bundles?: ReadonlyMap<string, string>;
  replay?: boolean;
}
