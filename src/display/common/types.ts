import type { CaseResult, EvaluationCase, EvaluationPhase } from '../../evaluation/index.ts';
import type { ReportCheckpoint } from '../../evaluation/report/index.ts';

export interface DisplayRunner {
  run(work: DisplayWork): Promise<ReportCheckpoint>;
  phase(entry: Readonly<EvaluationCase>, phase: EvaluationPhase): void;
  caseSaved(result: Readonly<CaseResult>, checkpoint: ReportCheckpoint): void;
  finish(finalCheckpoint: ReportCheckpoint): void | Promise<void>;
  dispose(): void | Promise<void>;
}

interface DisplayRunnerCallbacks {
  onPhase: DisplayRunner['phase'];
  onCaseSaved: DisplayRunner['caseSaved'];
}

export type DisplayWork = (
  callbacks: DisplayRunnerCallbacks,
) => ReportCheckpoint | Promise<ReportCheckpoint>;

export interface DisplayOptions {
  ui: 'auto' | 'interactive' | 'plain';
  color: 'auto' | 'always' | 'never';
  progress: 'auto' | 'plain' | 'none';
  width?: number;
  fullInput: boolean;
}

export interface LiveDisplayInput {
  kind: 'live';
  path: string;
  initialCheckpoint: ReportCheckpoint;
  entries: readonly Readonly<EvaluationCase>[];
  bundles?: ReadonlyMap<string, string>;
}

export interface ReplayDisplayInput {
  kind: 'replay';
  path: string;
  report: ReportCheckpoint;
}

export type DisplayInput = LiveDisplayInput | ReplayDisplayInput;
