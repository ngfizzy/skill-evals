import type { DisplayOptions } from '../../../display/index.ts';
import type { EvaluationRequest } from '../../../evaluation/index.ts';

import {
  buildCatalogOptions,
  buildDisplayOptions,
  ParseError,
  readFlags,
  validateFlagValues,
  type Command,
  type CommandContext,
} from '../common/index.ts';

import type { EvaluationAgentConfig } from './agent-factory.ts';
import { EvaluationRun } from './evaluation-run.ts';
import { evaluationFlags, evaluationFlagValues } from './flags.ts';

interface EvaluationOptions extends EvaluationRequest, DisplayOptions {
  agent: EvaluationAgentConfig;
}

export class EvaluationCommand implements Command<EvaluationOptions> {
  constructor(
    private readonly args: readonly string[],
    private readonly context: CommandContext,
  ) {}

  parseInput(): EvaluationOptions {
    const flags = readFlags(this.args, evaluationFlags);
    const values = validateFlagValues(flags, evaluationFlagValues);

    const { model } = flags;
    if (!model) throw new ParseError('Live runs require --model MODEL');

    const { adapter, timeout, context, effort, 'judge-effort': judgeEffort } = values;
    const { catalog, selection } = buildCatalogOptions(flags);

    return {
      catalog,
      selection: { ...selection, limit: values.limit },
      ...buildDisplayOptions(values, flags['full-input']),
      model,
      agent: {
        provider: 'codex',
        transport: adapter,
        ...(flags.codex ? { executable: flags.codex } : {}),
      },
      timeout,
      context,
      effort,
      judgeEffort,
      ...(flags['judge-model'] ? { judgeModel: flags['judge-model'] } : {}),
      ...(flags.output ? { output: flags.output } : {}),
    };
  }

  async run(options: EvaluationOptions): Promise<number> {
    const { io, signal } = this.context;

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
