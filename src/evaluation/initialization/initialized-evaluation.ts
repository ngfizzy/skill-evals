import { EvaluationRunner } from '../batch-runner.ts';
import type { Agent, ModelSettings } from '../common/agent.ts';
import { Judge } from '../judge/judge.ts';
import { Operator } from '../operator/operator.ts';
import { EvaluationOrchestrator } from '../orchestrator.ts';
import type { ReportCheckpoint, ReportWriter } from '../report/index.ts';
import type { EvaluationCallbacks, PreparedCase } from '../types.ts';

interface InitializedEvaluationInput {
  readonly initialCheckpoint: ReportCheckpoint;
  readonly writer: ReportWriter;
  readonly agent: Agent;
  readonly operatorSettings: ModelSettings;
  readonly judgeSettings: ModelSettings;
  readonly cases: PreparedCase[];
  readonly signal: AbortSignal;
}

export class InitializedEvaluation {
  constructor(private readonly input: InitializedEvaluationInput) {}

  get initialCheckpoint(): ReportCheckpoint {
    return this.input.initialCheckpoint;
  }

  get reportPath(): string {
    return this.input.writer.path;
  }

  run({ onPhase, onCaseSaved }: EvaluationCallbacks): Promise<ReportCheckpoint> {
    const { agent, operatorSettings, judgeSettings, writer, cases, initialCheckpoint, signal } =
      this.input;

    const orchestrator = new EvaluationOrchestrator({
      operator: new Operator(agent, operatorSettings),
      judge: new Judge(agent, judgeSettings),
    });
    const runner = new EvaluationRunner({ orchestrator, writer, onPhase, onCaseSaved });
    return runner.run({ cases, initialCheckpoint, signal });
  }
}
