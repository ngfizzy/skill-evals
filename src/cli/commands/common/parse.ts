import { parseArgs, type ParseArgsOptionsConfig } from 'node:util';

import type { z } from 'zod';

export type ParsedFlags<Definitions extends ParseArgsOptionsConfig> = ReturnType<
  typeof parseArgs<{ options: Definitions; strict: true }>
>['values'];

export function readFlags<const Definitions extends ParseArgsOptionsConfig>(
  args: readonly string[],
  options: Definitions,
): ParsedFlags<Definitions> {
  const { values } = parseArgs({
    args,
    strict: true,
    allowPositionals: false,
    options,
  });

  assertNonBlankOptionValues(values);
  return values;
}

export function validateFlagValues<Output>(values: object, schema: z.ZodType<Output>): Output {
  const parsed = schema.safeParse(values);
  if (!parsed.success) throw new Error(parsed.error.issues[0]?.message ?? 'Invalid option value');
  return parsed.data;
}

function assertNonBlankOptionValues(values: object): void {
  for (const value of Object.values(values).flat()) {
    if (typeof value === 'string' && !value.trim()) throw new Error('Option must not be empty');
  }
}
