import { selectRunDisplay, withRunDisplay, type TerminalIO } from '../../../display/index.ts';
import type { Agent } from '../../../evaluation/common/agent.ts';
import { initializeEvaluation, prepareRun } from '../../../evaluation/index.ts';

import type { CommandContext, Runnable } from '../common/index.ts';

import { parseEvaluationOptions, type EvaluationOptions } from './parser.ts';

export type CreateCliAgent = (
  options: Pick<EvaluationOptions, 'codex' | 'timeout' | 'adapter'>,
) => Agent;

export interface EvaluationCommandContext extends CommandContext {
  createAgent: CreateCliAgent;
}

export class EvaluationCommand implements Runnable {
  private constructor(
    private readonly options: EvaluationOptions,
    private readonly io: TerminalIO,
    private readonly createAgent: CreateCliAgent,
    private readonly signal?: AbortSignal,
  ) {}

  static fromInput(
    args: readonly string[],
    { io, createAgent, signal }: EvaluationCommandContext,
  ): EvaluationCommand {
    return new EvaluationCommand(parseEvaluationOptions(args), io, createAgent, signal);
  }

  async run(): Promise<number> {
    const { options, io, createAgent, signal } = this;

    const {
      codex,
      adapter,
      ui: _ui,
      color: _color,
      progress: _progress,
      width: _width,
      fullInput: _fullInput,
      ...request
    } = options;
    const controller = new AbortController();
    const abort = (): void => controller.abort();
    signal?.addEventListener('abort', abort, { once: true });
    if (signal?.aborted) abort();

    try {
      const prepared = await prepareRun(request, controller.signal);
      const openDisplay = selectRunDisplay(options, io, abort, controller.signal);

      const agent = createAgent({
        adapter,
        timeout: request.timeout,
        ...(codex ? { codex } : {}),
      });
      const evaluation = await initializeEvaluation(request, prepared, agent, controller.signal);
      const finalReport = await withRunDisplay(
        () =>
          openDisplay({
            initialCheckpoint: evaluation.initialCheckpoint,
            entries: prepared.selected,
            path: evaluation.reportPath,
            bundles: new Map(prepared.cases.map(({ entry, bundle }) => [entry.key, bundle])),
          }),
        io,
        evaluation.run,
      );

      const { summary } = finalReport;
      if (summary.errors || summary.pending || finalReport.interrupted) return 2;
      return summary.failed ? 1 : 0;
    } finally {
      signal?.removeEventListener('abort', abort);
    }
  }
}
