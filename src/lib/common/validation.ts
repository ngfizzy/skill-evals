import { z } from 'zod';

export function hasDuplicates(values: readonly unknown[]): boolean {
  return new Set(values).size !== values.length;
}

export function mapping(value: unknown): Record<string, unknown> {
  if (value === null || typeof value !== 'object' || Array.isArray(value)) {
    throw new Error('Expected a mapping in eval metadata');
  }
  return value as Record<string, unknown>;
}

export function array(value: unknown): unknown[] {
  if (!Array.isArray(value)) throw new Error('Expected an array in eval metadata');
  return value;
}

export function nonempty(value: unknown): string {
  if (typeof value !== 'string' || !value.trim()) throw new Error('Expected a nonempty string');
  return value;
}

export function strings(value: unknown): string[] {
  return array(value).map(nonempty);
}

export function choice<const Values extends readonly [string, ...string[]]>(values: Values) {
  return z.enum(values, {
    error: (issue) => `Expected one of ${values.join(', ')}; got ${String(issue.input)}`,
  });
}

export function positiveIntegerOption(name: string, maximum: number) {
  const error = `${name} must be a positive integer of at most ${maximum}`;

  return z
    .string()
    .regex(/^\d+$/, { error })
    .transform(Number)
    .pipe(z.int({ error }).positive({ error }).max(maximum, { error }));
}
