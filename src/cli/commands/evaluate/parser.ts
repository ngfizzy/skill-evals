import type { DisplayOptions } from '../../../display/index.ts';
import type { EvaluationRequest } from '../../../evaluation/index.ts';

import {
  buildCatalogOptions,
  buildDisplayOptions,
  readFlags,
  validateFlagValues,
} from '../common/index.ts';

import type { EvaluationAgentConfig } from './agent-factory.ts';
import { evaluationFlags, evaluationFlagValues } from './flags.ts';

export interface EvaluationOptions extends EvaluationRequest, DisplayOptions {
  agent: EvaluationAgentConfig;
}

export function parseEvaluationOptions(args: readonly string[]): EvaluationOptions {
  const flags = readFlags(args, evaluationFlags);
  const values = validateFlagValues(flags, evaluationFlagValues);

  const { model } = flags;
  if (!model) throw new Error('Live runs require --model MODEL');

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
