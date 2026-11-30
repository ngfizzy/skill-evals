import type { AgentStopReason } from '../common/agent.ts';
import type { EvaluationCase } from '../common/schemas.ts';

export interface OperatorInput {
  entry: Pick<EvaluationCase, 'prompt'>;
  bundle: string;
  signal?: AbortSignal;
  onStart?: () => void;
}

export type OperatorOutcome = { prompt: string } & (
  { response: string } | { error: string; error_reason?: AgentStopReason }
);
