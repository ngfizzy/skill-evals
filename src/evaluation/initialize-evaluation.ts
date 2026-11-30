import {
  createInitialCheckpoint,
  defaultReportPath,
  ReportWriter,
  type ReportCheckpoint,
} from './report/index.ts';

import { EvaluationRunner } from './batch-runner.ts';
import type { Agent } from './common/agent.ts';
import { Judge } from './judge/judge.ts';
import { Operator } from './operator/operator.ts';
import { EvaluationOrchestrator } from './orchestrator.ts';
import type { PreparedRun } from './prepare-run.ts';
import type { EvaluationCallbacks, EvaluationRequest } from './types.ts';

interface InitializedEvaluation {
  initialCheckpoint: ReportCheckpoint;
  reportPath: string;
  run(callbacks: EvaluationCallbacks): Promise<ReportCheckpoint>;
}

export async function initializeEvaluation(
  request: EvaluationRequest,
  { selected, cases, gitSources }: PreparedRun,
  agent: Agent,
  signal: AbortSignal,
): Promise<InitializedEvaluation> {
  await agent.preflight(signal);
  signal.throwIfAborted();

  const operatorSettings = { model: request.model, effort: request.effort };
  const judgeSettings = {
    model: request.judgeModel ?? request.model,
    effort: request.judgeEffort,
  };
  const initialCheckpoint = createInitialCheckpoint({
    agent_version: agent.version,
    ...agent.provenance,
    model: operatorSettings.model,
    judge_model: judgeSettings.model,
    context: request.context,
    reasoning_effort: operatorSettings.effort,
    judge_reasoning_effort: judgeSettings.effort,
    timeout_seconds: request.timeout,
    selected_cases: selected.length,
    ...(gitSources.length ? { git_sources: gitSources } : {}),
  });

  const writer = await ReportWriter.create(
    request.output ?? defaultReportPath(),
    initialCheckpoint,
  );

  return {
    initialCheckpoint,
    reportPath: writer.path,
    run({ onPhase, onCaseSaved }) {
      const orchestrator = new EvaluationOrchestrator({
        operator: new Operator(agent, operatorSettings),
        judge: new Judge(agent, judgeSettings),
      });
      const runner = new EvaluationRunner({ orchestrator, writer, onPhase, onCaseSaved });
      return runner.run({ cases, initialCheckpoint, signal });
    },
  };
}
