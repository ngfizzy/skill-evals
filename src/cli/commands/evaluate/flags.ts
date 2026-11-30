import { z } from 'zod';

import { choice, positiveIntegerOption } from '../../../lib/common/index.ts';

import { catalogFlags, displayFlags, displayFlagShape } from '../common/index.ts';
import { limitOption, MAX_NUMERIC_OPTION } from '../common/limits.ts';

export const evaluationFlags = {
  ...catalogFlags,
  limit: { type: 'string' },
  timeout: { type: 'string' },
  model: { type: 'string' },
  'judge-model': { type: 'string' },
  codex: { type: 'string' },
  adapter: { type: 'string' },
  context: { type: 'string' },
  effort: { type: 'string' },
  'judge-effort': { type: 'string' },
  output: { type: 'string' },
  ...displayFlags,
} as const;

const reasoningEffort = choice(['low', 'medium', 'high', 'xhigh']).default('low');

export const evaluationFlagValues = z.object({
  limit: limitOption.default(5),
  timeout: positiveIntegerOption('timeout', MAX_NUMERIC_OPTION).default(120),
  adapter: choice(['cli', 'sdk']).default('cli'),
  context: choice(['full', 'focused']).default('full'),
  effort: reasoningEffort,
  'judge-effort': reasoningEffort,
  ...displayFlagShape,
});
