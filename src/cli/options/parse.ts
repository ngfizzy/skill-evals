import { parseArgs } from 'node:util';

import { z } from 'zod';

import type { DisplayOptions } from '../../display/index.ts';
import { choice, positiveIntegerOption } from '../../lib/common/index.ts';

import type { Options } from './types.ts';

export function parseOptions(args: readonly string[]): Options {
  const { values } = parseArgs({
    args,
    strict: true,
    allowPositionals: false,
    options: {
      root: { type: 'string', multiple: true },
      'load-skill': { type: 'string', multiple: true },
      skill: { type: 'string', multiple: true },
      case: { type: 'string', multiple: true },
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
      list: { type: 'boolean' },
      help: { type: 'boolean', short: 'h' },
      color: { type: 'string' },
      progress: { type: 'string' },
      width: { type: 'string' },
      ui: { type: 'string' },
      view: { type: 'string' },
      'full-input': { type: 'boolean' },
    },
  });

  for (const value of Object.values(values).flat()) {
    if (typeof value === 'string' && !value.trim()) throw new Error('Option must not be empty');
  }

  const evaluationOptions = [
    'root',
    'load-skill',
    'skill',
    'case',
    'model',
    'judge-model',
    'codex',
    'adapter',
    'output',
    'list',
    'limit',
    'timeout',
    'context',
    'effort',
    'judge-effort',
  ] as const;
  if (values.view && evaluationOptions.some((key) => values[key] !== undefined)) {
    throw new Error('--view accepts display options only; it never runs evaluations');
  }

  const parsed = optionValues.safeParse(values);
  if (!parsed.success) throw new Error(parsed.error.issues[0]?.message ?? 'Invalid option value');

  const {
    limit,
    timeout,
    adapter,
    context,
    effort,
    'judge-effort': judgeEffort,
    color,
    progress,
    ui,
    width,
  } = parsed.data;

  const display: DisplayOptions = {
    color,
    progress,
    ui,
    fullInput: values['full-input'] ?? false,
    ...(width === undefined ? {} : { width }),
  };

  if (values.help) return { mode: 'help' };
  if (values.view) return { mode: 'view', path: values.view, ...display };

  const catalog = {
    roots: values.root?.length ? values.root : [process.cwd()],
    loadSkills: values['load-skill'] ?? [],
  };
  const filters = {
    skills: values.skill ?? [],
    cases: values.case ?? [],
  };
  if (values.list) return { mode: 'list', catalog, selection: filters };
  if (!values.model) throw new Error('Live runs require --model MODEL');

  return {
    mode: 'evaluate',
    catalog,
    selection: { ...filters, limit },
    ...display,
    model: values.model,
    adapter,
    timeout,
    context,
    effort,
    judgeEffort,
    ...(values.codex ? { codex: values.codex } : {}),
    ...(values['judge-model'] ? { judgeModel: values['judge-model'] } : {}),
    ...(values.output ? { output: values.output } : {}),
  };
}

const MAX_NUMERIC_OPTION = 2_147_483;
const reasoningEffort = choice(['low', 'medium', 'high', 'xhigh']).default('low');

const optionValues = z.object({
  limit: positiveIntegerOption('limit', MAX_NUMERIC_OPTION).default(5),
  timeout: positiveIntegerOption('timeout', MAX_NUMERIC_OPTION).default(120),
  adapter: choice(['cli', 'sdk']).default('cli'),
  context: choice(['full', 'focused']).default('full'),
  effort: reasoningEffort,
  'judge-effort': reasoningEffort,
  color: choice(['auto', 'always', 'never']).default('auto'),
  progress: choice(['auto', 'plain', 'none']).default('auto'),
  ui: choice(['auto', 'interactive', 'plain']).default('auto'),
  width: positiveIntegerOption('width', MAX_NUMERIC_OPTION).optional(),
});
