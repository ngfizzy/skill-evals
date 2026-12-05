import { selectRunDisplay, withRunDisplay, type TerminalIO } from '../../../display/index.ts';
import { EvaluationInitializer, EvaluationRunPreparer } from '../../../evaluation/index.ts';

import type { CommandContext, Runnable } from '../common/index.ts';

import { createEvaluationAgent } from './agent-factory.ts';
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
      const prepared = await EvaluationRunPreparer.prepare(request, controller.signal);
      const openDisplay = selectRunDisplay(options, io, abort, controller.signal);

      const agent = await createEvaluationAgent(agentConfig, request.timeout);
      const evaluation = await EvaluationInitializer.init(
        request,
        prepared,
        agent,
        controller.signal,
      );
      const finalReport = await withRunDisplay(
        () =>
          openDisplay({
            initialCheckpoint: evaluation.initialCheckpoint,
            entries: prepared.selected,
            path: evaluation.reportPath,
            bundles: new Map(prepared.cases.map(({ entry, bundle }) => [entry.key, bundle])),
          }),
        io,
        (callbacks) => evaluation.run(callbacks),
      );

      const { summary } = finalReport;
      if (summary.errors || summary.pending || finalReport.interrupted) return 2;
      return summary.failed ? 1 : 0;
    } finally {
      signal?.removeEventListener('abort', abort);
    }
  }
}
