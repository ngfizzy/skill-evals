import type { Agent } from '../../../evaluation/common/agent.ts';
import type { Adapter } from '../../../evaluation/runtime/codex-agent.ts';

export type EvaluationAgentConfig = {
  provider: 'codex';
  executable?: string;
  transport: Adapter;
};

export async function createEvaluationAgent(
  config: EvaluationAgentConfig,
  timeout: number,
): Promise<Agent> {
  const { CodexAgent } = await import('../../../evaluation/runtime/codex-agent.ts');
  return new CodexAgent(config.executable, timeout, config.transport);
}
