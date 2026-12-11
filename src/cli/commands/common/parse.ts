import { parseArgs, type ParseArgsOptionsConfig } from 'node:util';

import type { z } from 'zod';

import { ParseError } from './parse-error.ts';

const INPUT_ERROR_CODES: ReadonlySet<unknown> = new Set([
  'ERR_PARSE_ARGS_UNKNOWN_OPTION',
  'ERR_PARSE_ARGS_INVALID_OPTION_VALUE',
  'ERR_PARSE_ARGS_UNEXPECTED_POSITIONAL',
]);

export type ParsedFlags<Definitions extends ParseArgsOptionsConfig> = ReturnType<
  typeof parseArgs<{ options: Definitions; strict: true }>
>['values'];

export function readFlags<const Definitions extends ParseArgsOptionsConfig>(
  args: readonly string[],
  options: Definitions,
): ParsedFlags<Definitions> {
  try {
    const { values } = parseArgs({
      args,
      strict: true,
      allowPositionals: false,
      options,
    });

    assertNonBlankOptionValues(values);
    return values;
  } catch (error) {
    if (error instanceof Error && 'code' in error && INPUT_ERROR_CODES.has(error.code)) {
      throw new ParseError(error.message, { cause: error });
    }

    throw error;
  }
}

export function validateFlagValues<Output>(values: object, schema: z.ZodType<Output>): Output {
  const parsed = schema.safeParse(values);
  if (!parsed.success)
    throw new ParseError(parsed.error.issues[0]?.message ?? 'Invalid option value');
  return parsed.data;
}

function assertNonBlankOptionValues(values: object): void {
  for (const value of Object.values(values).flat()) {
    if (typeof value === 'string' && !value.trim())
      throw new ParseError('Option must not be empty');
  }
}
