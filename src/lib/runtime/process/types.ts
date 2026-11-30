export class ProcessTeardownError extends Error {}

export type SupervisedOutcome =
  { code: number | null; signal: NodeJS.Signals | null } | { error: 'spawn' | 'teardown' };

export interface ProcessOptions {
  input: string;
  timeoutMs: number;
  directory: string;
  signal?: AbortSignal;
  env?: NodeJS.ProcessEnv;
  outputLimits?: { stdout: number; stderr: number };
  onStdout?: (chunk: Buffer) => void;
  // A cooperative child can report a failure and retain ownership of pending cleanup.
  detachOnStdout?: (chunk: Buffer) => Error | undefined;
  termination?: 'process-group' | 'leader' | 'cooperative';
}
