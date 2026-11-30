import type { ProcessGuardian } from '../../lib/runtime/process/guardian.ts';

import type { LaunchRequest, Turn } from './protocol.ts';

export type RuntimeTarget = Pick<LaunchRequest, 'adapter' | 'executable'>;
export type TurnTarget = RuntimeTarget & Pick<LaunchRequest, 'timeoutMs'>;

export interface TurnRuntime {
  workspace: string;
  contextDirectory: string;
  workDirectory: string;
  env: NodeJS.ProcessEnv;
  guardian: ProcessGuardian;
  lease: number;
  onTeardownFailure: () => void;
}

export interface EvaluationTransport {
  preflight(target: RuntimeTarget, workspace: string, signal: AbortSignal): Promise<string>;
  turn(target: TurnTarget, turn: Turn, runtime: TurnRuntime, signal: AbortSignal): Promise<string>;
}
