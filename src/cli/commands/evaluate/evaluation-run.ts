import {
  displaySelector,
  withRunDisplay,
  type DisplayOptions,
  type LiveDisplayInput,
  type TerminalIO,
} from '../../../display/index.ts';
import {
  EvaluationInitializer,
  EvaluationRunPreparer,
  type EvaluationRequest,
} from '../../../evaluation/index.ts';
import type { InitializedEvaluation } from '../../../evaluation/initialization/initialized-evaluation.ts';
import type { PreparedRun } from '../../../evaluation/preparation/evaluation-run-preparer.ts';
import type { ReportCheckpoint } from '../../../evaluation/report/index.ts';

import { createEvaluationAgent, type EvaluationAgentConfig } from './agent-factory.ts';

interface EvaluationDisplayOptions {
  options: DisplayOptions;
  io: TerminalIO;
  abort: () => void;
}

export class EvaluationRun {
  constructor(
    private readonly request: EvaluationRequest,
    private readonly agentConfig: EvaluationAgentConfig,
    private readonly signal: AbortSignal,
    private readonly display?: EvaluationDisplayOptions,
  ) {}

  withDisplay(display: EvaluationDisplayOptions): EvaluationRun {
    return new EvaluationRun(this.request, this.agentConfig, this.signal, display);
  }

  async run(): Promise<ReportCheckpoint> {
    const prepared = await EvaluationRunPreparer.prepare(this.request, this.signal);
    const runWithDisplay = this.display ? this.prepareDisplay(this.display) : undefined;
    const evaluation = await this.initialize(prepared);

    return runWithDisplay
      ? runWithDisplay(prepared, evaluation)
      : evaluation.run({ onPhase() {}, onCaseSaved() {} });
  }

  private async initialize(prepared: PreparedRun): Promise<InitializedEvaluation> {
    const agent = await createEvaluationAgent(this.agentConfig, this.request.timeout);
    return EvaluationInitializer.init(this.request, prepared, agent, this.signal);
  }

  private prepareDisplay({ options, io, abort }: EvaluationDisplayOptions) {
    const display = displaySelector.select(options.ui, io.terminal);

    return (prepared: PreparedRun, evaluation: InitializedEvaluation) => {
      const input: LiveDisplayInput = {
        kind: 'live',
        path: evaluation.reportPath,
        initialCheckpoint: evaluation.initialCheckpoint,
        entries: prepared.selected,
        bundles: new Map(prepared.cases.map(({ entry, bundle }) => [entry.key, bundle])),
      };

      return withRunDisplay(
        () => display.open(input, options, io, this.signal, abort),
        io,
        (callbacks) => evaluation.run(callbacks),
      );
    };
  }
}
