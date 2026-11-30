export const CODEX_ERROR_CODES = [
  'interrupted',
  'invalid-output',
  'login-required',
  'operation-failed',
  'output-limit',
  'timed-out',
  'tool-activity',
  'turn-failed',
  'unsupported-runtime',
] as const;

export type CodexErrorCode = (typeof CODEX_ERROR_CODES)[number];

export class CodexError extends Error {
  constructor(readonly code: CodexErrorCode) {
    super(code);
    this.name = 'CodexError';
  }
}
