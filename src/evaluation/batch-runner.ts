import { withSummary } from './report/helpers.ts';
import type { ReportCheckpoint } from './report/types.ts';

import type { EvaluationRunOptions, EvaluationRunnerDependencies } from './types.ts';

export class EvaluationRunner {
  constructor(private readonly dependencies: EvaluationRunnerDependencies) {}

  async run({ cases, initialCheckpoint, signal }: EvaluationRunOptions): Promise<ReportCheckpoint> {
    const { orchestrator, writer, onPhase, onCaseSaved } = this.dependencies;
    let checkpoint = initialCheckpoint;
    let stopped = false;

    for (const preparedCase of cases) {
      if (signal.aborted) break;
      const result = await orchestrator.evaluate(preparedCase, {
        signal,
        onPhase: (phase) => onPhase(preparedCase.entry, phase),
      });

      const nextCheckpoint = withSummary({
        ...checkpoint,
        results: [...checkpoint.results, result],
      });
      await writer.write(nextCheckpoint);
      checkpoint = nextCheckpoint;

      onCaseSaved(result, checkpoint);
      stopped = result.error_reason !== undefined;
      if (stopped) break;
    }

    const finalCheckpoint = signal.aborted
      ? { ...checkpoint, interrupted: true }
      : stopped
        ? checkpoint
        : { ...checkpoint, finished_at: new Date().toISOString() };
    await writer.write(finalCheckpoint);
    return finalCheckpoint;
  }
}
