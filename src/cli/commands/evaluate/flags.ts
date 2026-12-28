import type { Command } from 'commander';
import { z } from 'zod';

import { choice, positiveIntegerOption } from '../../../lib/common/index.ts';

import { catalogFlagValues, displayFlagValues } from '../common/index.ts';
import { limitOption, MAX_NUMERIC_OPTION } from '../common/limits.ts';
import { valueOption } from '../common/parse.ts';

export function registerEvaluationFlags(program: Command): void {
  program
    .addOption(valueOption('--timeout [seconds]'))
    .addOption(valueOption('--model [model]'))
    .addOption(valueOption('--judge-model [model]'))
    .addOption(valueOption('--codex [path]'))
    .addOption(valueOption('--adapter [name]'))
    .addOption(valueOption('--context [mode]'))
    .addOption(valueOption('--effort [level]'))
    .addOption(valueOption('--judge-effort [level]'))
    .addOption(valueOption('--output [path]'));
}

const reasoningEffort = choice(['low', 'medium', 'high', 'xhigh']).default('low');

export const evaluationFlagValues = z.object({
  limit: limitOption.default(5),
  timeout: positiveIntegerOption('timeout', MAX_NUMERIC_OPTION).default(120),
  adapter: choice(['cli', 'sdk']).default('cli'),
  context: choice(['full', 'focused']).default('full'),
  effort: reasoningEffort,
  judgeEffort: reasoningEffort,
  ...displayFlagValues.shape,
  ...catalogFlagValues.shape,
  model: z.string().optional(),
  judgeModel: z.string().optional(),
  codex: z.string().optional(),
  output: z.string().optional(),
});
