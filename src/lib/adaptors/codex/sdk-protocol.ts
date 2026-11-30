import { z } from 'zod';

import { readBoundedText } from '../../common/index.ts';
import { MAX_OUTPUT } from '../../runtime/process/index.ts';

import { CODEX_ERROR_CODES, CodexError } from './errors.ts';

export const MAX_SDK_INPUT = 16 * 1024 * 1024;
export const MAX_SDK_RESULT = 6 * MAX_OUTPUT + 128;

export const sdkTurnSchema = z.strictObject({
  prompt: z.string(),
  model: z.string().min(1),
  effort: z.enum(['low', 'medium', 'high', 'xhigh']),
  schema: z.record(z.string(), z.unknown()).optional(),
});
export type CodexTurn = z.infer<typeof sdkTurnSchema>;

export const sdkResultSchema = z.union([
  z.strictObject({ response: z.string() }),
  z.strictObject({ error: z.enum(CODEX_ERROR_CODES) }),
]);

export function readSdkText(
  input: AsyncIterable<Buffer | string>,
  maximum: number,
): Promise<string> {
  return readBoundedText(input, maximum, () => new CodexError('output-limit'));
}
