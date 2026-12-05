import { join } from 'node:path';

import type { Agent } from '../../src/evaluation/common/agent.ts';
import {
  EvaluationInitializer,
  EvaluationRunPreparer,
  type EvaluationRequest,
} from '../../src/evaluation/index.ts';

export async function initializeFixtureEvaluation(
  root: string,
  agent: Agent,
  options: Partial<EvaluationRequest> = {},
  signal: AbortSignal = new AbortController().signal,
) {
  const request: EvaluationRequest = {
    catalog: { roots: [root] },
    selection: { skills: [], cases: [] },
    context: 'full',
    model: 'candidate',
    effort: 'low',
    judgeEffort: 'low',
    timeout: 1,
    output: join(root, 'report.json'),
    ...options,
  };

  const prepared = await EvaluationRunPreparer.prepare(request, signal);
  return EvaluationInitializer.init(request, prepared, agent, signal);
}
