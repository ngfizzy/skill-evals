import type { Agent } from '../common/agent.ts';
import type { PreparedRun } from '../preparation/evaluation-run-preparer.ts';
import { createInitialCheckpoint, defaultReportPath, ReportWriter } from '../report/index.ts';
import type { EvaluationRequest } from '../types.ts';

import { InitializedEvaluation } from './initialized-evaluation.ts';

export class EvaluationInitializer {
  static async init(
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

    return new InitializedEvaluation({
      initialCheckpoint,
      writer,
      agent,
      operatorSettings,
      judgeSettings,
      cases,
      signal,
    });
  }
}
