import type { CaseResult, EvaluationCase, EvaluationPhase } from '../../../evaluation/index.ts';
import { singleLine } from '../../../lib/common/index.ts';
import type { ReportCheckpoint } from '../../../evaluation/report/index.ts';

import type {
  DisplayInput,
  DisplayOptions,
  DisplayRunner,
  DisplayWork,
  TerminalIO,
} from '../../common/index.ts';
import {
  colorEnabled,
  usesLiveProgress,
  writeRunSummary,
  writeStatusLine,
} from '../../common/terminal/index.ts';
import type { InteractiveSession, ViewSnapshot } from '../../modes/interactive/index.ts';
import { DisplayLifetimeManager } from '../display-lifetime-manager.ts';

export class InteractiveDisplayRunner implements DisplayRunner {
  private disposed = false;

  constructor(
    private snapshot: ViewSnapshot,
    private readonly session: InteractiveSession,
    private readonly output: { io: TerminalIO; options: DisplayOptions; replay: boolean },
    private readonly lifetime: DisplayLifetimeManager,
  ) {}

  static async open(
    input: DisplayInput,
    options: DisplayOptions,
    io: TerminalIO,
    signal: AbortSignal,
    onStop?: () => void,
  ): Promise<InteractiveDisplayRunner> {
    const { createInteractive } = await import('../../modes/interactive/index.ts');
    const replay = input.kind === 'replay';
    const snapshot: ViewSnapshot = replay
      ? {
          report: input.report,
          entries: input.report.results,
          path: input.path,
          finished: true,
        }
      : {
          report: input.initialCheckpoint,
          entries: input.entries,
          path: input.path,
          finished: false,
          ...(input.bundles ? { bundles: input.bundles } : {}),
        };

    const session = await createInteractive(snapshot, options, signal, onStop);
    return new InteractiveDisplayRunner(
      snapshot,
      session,
      { io, options, replay },
      new DisplayLifetimeManager(io),
    );
  }

  run(work: DisplayWork): Promise<ReportCheckpoint> {
    return this.lifetime.run(this, work);
  }

  phase = (entry: Readonly<EvaluationCase>, phase: EvaluationPhase): void => {
    this.snapshot = { ...this.snapshot, current: { key: entry.key, phase } };
    this.session.update(this.snapshot);
  };

  caseSaved = (_result: Readonly<CaseResult>, checkpoint: ReportCheckpoint): void => {
    this.snapshot = { ...this.snapshot, report: checkpoint };
    this.session.update(this.snapshot);
  };

  finish = async (finalCheckpoint: ReportCheckpoint): Promise<void> => {
    const { io, options, replay } = this.output;

    if (!replay) {
      this.session.update({ ...this.snapshot, report: finalCheckpoint, finished: true });
    }

    await this.session.wait();
    await this.dispose();

    if (!replay) io.out(`Report: ${singleLine(this.snapshot.path)}`);

    const terminal = io.terminal;
    const color = colorEnabled(options.color, terminal?.environment, !!terminal?.stdoutTTY);
    if (usesLiveProgress(options.progress, terminal)) writeStatusLine(terminal);
    writeRunSummary(finalCheckpoint, io, color);
  };

  dispose = async (): Promise<void> => {
    if (this.disposed) return;

    this.disposed = true;
    await this.session.dispose();
  };
}
