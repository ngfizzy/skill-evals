import { Option, type Command } from 'commander';
import type { z } from 'zod';

import type { CliOptions } from './contracts.ts';
import { ParseError } from './parse-error.ts';

export function validateFlags<Output>(values: CliOptions, schema: z.ZodType<Output>): Output {
  for (const value of Object.values(values).flat()) {
    if (typeof value === 'string' && !value.trim())
      throw new ParseError('Option must not be empty');
  }

  const parsed = schema.safeParse(values);
  if (!parsed.success)
    throw new ParseError(parsed.error.issues[0]?.message ?? 'Invalid option value');

  return parsed.data;
}

export interface Selector {
  option: Option;
  allowed: object;
}

export function registerSelectors(program: Command, selectors: Selector[]): void {
  for (const { option } of selectors) program.addOption(option);

  const names = program.options.map((option) => option.attributeName());
  for (const { option, allowed } of selectors) {
    option.conflicts(
      names.filter((name) => name !== option.attributeName() && !Object.hasOwn(allowed, name)),
    );
  }
}

// Commander consumes the next flag for <required> values. Use [value] with a
// rejecting preset so --model --list cannot start a live run. --model=--list is literal.
export function valueOption(flags: string, repeatable = false): Option {
  const option = new Option(flags).preset('');
  return option.argParser((value, previous: string | string[] | undefined) => {
    if (!value) throw new ParseError(`Option must not be empty: ${option.long}`);
    if (!repeatable) return value;
    return Array.isArray(previous) ? [...previous, value] : [value];
  });
}

export function helpOption(): Option {
  // Capture attached text so Commander cannot interpret -h- as help followed by --.
  return new Option('-h, --help [value]')
    .preset(true)
    .argParser((value: unknown, count: number = 0) => {
      if (value !== true) throw new ParseError('Pass either --help or -h on its own');
      return count + 1;
    });
}
