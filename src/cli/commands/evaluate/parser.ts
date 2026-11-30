import type { DisplayOptions } from '../../../display/index.ts';
import type { EvaluationRequest } from '../../../evaluation/index.ts';
import type { Adapter } from '../../../evaluation/runtime/codex-agent.ts';

import {
  buildCatalogOptions,
  buildDisplayOptions,
  readFlags,
  validateFlagValues,
} from '../common/index.ts';

import { evaluationFlags, evaluationFlagValues } from './flags.ts';

export interface EvaluationOptions extends EvaluationRequest, DisplayOptions {
  codex?: string;
  adapter: Adapter;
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
    adapter,
    timeout,
    context,
    effort,
    judgeEffort,
    ...(flags.codex ? { codex: flags.codex } : {}),
    ...(flags['judge-model'] ? { judgeModel: flags['judge-model'] } : {}),
    ...(flags.output ? { output: flags.output } : {}),
  };
}
