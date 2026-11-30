import { z } from 'zod';

import { AUTH_ERROR_CODES, AuthError } from '../../auth/contracts/errors.ts';
import { readBoundedText } from '../../lib/common/index.ts';
import { MAX_OUTPUT } from '../../lib/runtime/process/index.ts';

import { AgentCallError, type AgentStopReason } from '../common/agent.ts';

export const CLEANUP_NOTICE = '{"error":"cleanup-required"}\n';

export const LOCK_WAIT_MS = 120_000;

export const MAX_CALL_INPUT = 16 * 1024 * 1024;
export const MAX_CALL_RESULT = 6 * MAX_OUTPUT + 128;

export const turnSchema = z.strictObject({
  prompt: z.string(),
  model: z.string().min(1),
  effort: z.enum(['low', 'medium', 'high', 'xhigh']),
  schema: z.record(z.string(), z.unknown()).optional(),
});
export type Turn = z.infer<typeof turnSchema>;

export const launchSchema = z.strictObject({
  adapter: z.enum(['cli', 'sdk']),
  executable: z.string(),
  timeoutMs: z.int().positive(),
  store: z.strictObject({
    directory: z.string(),
    authFile: z.string(),
    normalDirectory: z.string(),
  }),
  turn: turnSchema.optional(),
});
export type LaunchRequest = z.infer<typeof launchSchema>;

const evalErrorCodes = [
  ...AUTH_ERROR_CODES,
  'timed-out',
  'invalid-output',
  'output-limit',
  'tool-activity',
  'turn-failed',
] as const;
export type EvalErrorCode = (typeof evalErrorCodes)[number];

export class EvalError extends AgentCallError {
  constructor(readonly code: EvalErrorCode) {
    super(evalMessage(code), stopReason(code));
  }
}

function stopReason(code: EvalErrorCode): AgentStopReason | undefined {
  if (code === 'login-required' || code === 'cleanup-required') return code;

  if (code === 'invalid-store' || code === 'invalid-credentials') return 'credential-state-changed';
}

const messages = {
  'login-required': 'Sign in with ChatGPT using skill-evals auth login.',
  'timed-out': 'Agent timed out',
  'invalid-output': 'Agent returned invalid or incomplete output',
  'output-limit': 'Agent output exceeded 2097152 bytes',
  'tool-activity': 'Unexpected tool activity in response-only evaluation',
  'turn-failed': 'Agent turn failed',
};

function evalMessage(code: EvalErrorCode): string {
  if (Object.hasOwn(messages, code)) return messages[code as keyof typeof messages];

  return new AuthError(code as (typeof AUTH_ERROR_CODES)[number]).message;
}

export function evalErrorCode(error: unknown): EvalErrorCode {
  if (error instanceof EvalError || error instanceof AuthError) return error.code;
  return 'operation-failed';
}

export const launchResultSchema = z.union([
  z.strictObject({ response: z.string() }),
  z.strictObject({ error: z.enum(evalErrorCodes) }),
]);

export function readText(input: AsyncIterable<Buffer | string>, maximum: number): Promise<string> {
  return readBoundedText(input, maximum, () => new EvalError('output-limit'));
}

export class CleanupNotice {
  private prefix = '';
  private looking = true;
  failureReported = false;

  receive(chunk: Buffer): EvalError | undefined {
    if (!this.looking || this.prefix.length + chunk.length > CLEANUP_NOTICE.length) {
      this.looking = false;
      return;
    }

    this.prefix += chunk.toString('utf8');
    this.looking = CLEANUP_NOTICE.startsWith(this.prefix);
    if (this.prefix === CLEANUP_NOTICE) {
      this.failureReported = true;
      return new EvalError('cleanup-required');
    }
  }
}
