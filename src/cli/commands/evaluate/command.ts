import type { TerminalIO } from '../../../display/index.ts';

import type { CommandContext, Runnable } from '../common/index.ts';

import { EvaluationRun } from './evaluation-run.ts';
import { parseEvaluationOptions, type EvaluationOptions } from './parser.ts';

export class EvaluationCommand implements Runnable {
  private constructor(
    private readonly options: EvaluationOptions,
    private readonly io: TerminalIO,
    private readonly signal?: AbortSignal,
  ) {}

  static fromInput(args: readonly string[], { io, signal }: CommandContext): EvaluationCommand {
    return new EvaluationCommand(parseEvaluationOptions(args), io, signal);
  }

  async run(): Promise<number> {
    const { options, io, signal } = this;

    const {
      agent: agentConfig,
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
      const finalReport = await new EvaluationRun(request, agentConfig, controller.signal)
        .withDisplay({ options, io, abort })
        .run();

      const { summary } = finalReport;
      if (summary.errors || summary.pending || finalReport.interrupted) return 2;
      return summary.failed ? 1 : 0;
    } finally {
      signal?.removeEventListener('abort', abort);
    }
  }
}
