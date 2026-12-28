import type { CaseResult, EvaluationCase, EvaluationPhase } from '../../../evaluation/index.ts';
import { millisecondsToSeconds, singleLine } from '../../../lib/common/index.ts';
import type { ReportCheckpoint } from '../../../evaluation/report/index.ts';

import type {
  DisplayInput,
  DisplayOptions,
  DisplayRunner,
  DisplayWork,
  TerminalIO,
} from '../../common/index.ts';
import { writeCaseResult } from '../../modes/plain/index.ts';
import {
  colorEnabled,
  paint,
  usesLiveProgress,
  writeRunSummary,
  writeStatusLine,
} from '../../common/terminal/index.ts';
import { DisplayLifetimeManager } from '../display-lifetime-manager.ts';

export class PlainDisplayRunner implements DisplayRunner {
  private readonly started = Date.now();
  private readonly outColor: boolean;
  private readonly errColor: boolean;
  private readonly live: boolean;
  private readonly plain: boolean;
  private readonly width: number;
  private checkpoint: Pick<ReportCheckpoint, 'results' | 'selected_cases'> = {
    results: [],
    selected_cases: 0,
  };
  private current: { key: string; phase: EvaluationPhase } | undefined;
  private timer: ReturnType<typeof setInterval> | undefined;
  private frame = 0;
  private readonly fullInput: boolean;

  constructor(
    private readonly io: TerminalIO,
    options: Pick<DisplayOptions, 'color' | 'progress' | 'width'> & { fullInput?: boolean },
    private readonly lifetime: DisplayLifetimeManager,
  ) {
    this.fullInput = options.fullInput ?? false;
    const capabilities = io.terminal;
    const environment = capabilities?.environment;

    this.outColor = colorEnabled(options.color, environment, !!capabilities?.stdoutTTY);
    this.errColor = colorEnabled(options.color, environment, !!capabilities?.stderrTTY);

    this.live = usesLiveProgress(options.progress, capabilities);
    this.plain =
      options.progress === 'plain' || (options.progress === 'auto' && !!capabilities && !this.live);
    this.width = options.width ?? (capabilities?.stdoutTTY ? capabilities.columns : Infinity);
  }

  // eslint-disable-next-line @typescript-eslint/require-await -- Both providers reject setup failures asynchronously.
  static async open(
    input: DisplayInput,
    options: DisplayOptions,
    io: TerminalIO,
  ): Promise<PlainDisplayRunner> {
    const runner = new PlainDisplayRunner(io, options, new DisplayLifetimeManager(io));
    runner.start(input.kind === 'live' ? input.initialCheckpoint : input.report, input.path);

    if (input.kind === 'replay')
      for (const result of input.report.results) runner.caseSaved(result, input.report);

    return runner;
  }

  run(work: DisplayWork): Promise<ReportCheckpoint> {
    return this.lifetime.run(this, work);
  }

  start(report: ReportCheckpoint, path: string): void {
    this.checkpoint = report;
    this.io.out(paint('skill-evals · response-only evaluation', 36, this.outColor));
    this.io.out(
      `Operator: ${singleLine(report.model)} · Grader: ${singleLine(report.judge_model)}`,
    );
    this.io.out(
      `Selected: ${report.selected_cases} case(s) · Protocol: ${report.evaluation_protocol}`,
    );
    this.io.out(`Report: ${singleLine(path)}`);
  }

  phase = (entry: Readonly<EvaluationCase>, phase: EvaluationPhase): void => {
    this.current = { key: singleLine(entry.key), phase };
    if (this.plain) this.io.err(this.status(false));
    if (this.live) {
      this.draw();
      this.timer ??= setInterval(() => this.draw(), 100);
      this.timer.unref();
    }
  };

  caseSaved = (result: Readonly<CaseResult>, checkpoint: ReportCheckpoint): void => {
    this.clear();
    this.checkpoint = checkpoint;
    this.current = undefined;

    writeCaseResult(result, this.io, this.outColor, this.width, this.fullInput);
  };

  finish = (report: ReportCheckpoint): void => {
    this.dispose();
    writeRunSummary(report, this.io, this.outColor);
  };

  dispose = (): void => {
    if (this.timer) clearInterval(this.timer);
    this.timer = undefined;
    this.clear();
  };

  private status(animated: boolean): string {
    const { results, selected_cases: selected } = this.checkpoint;
    const completed = results.length;
    const phase = this.current?.phase === 'candidate' ? 'operator' : 'grader';
    const elapsed = Math.floor(millisecondsToSeconds(Date.now() - this.started));
    const marker = animated ? ['|', '/', '-', '\\'][this.frame++ % 4]! + ' ' : '';
    let text = `${marker}${completed}/${selected} complete · case ${completed + 1}/${selected} ${this.current?.key ?? ''} · ${phase} running · ${elapsed}s`;

    const columns = this.io.terminal?.columns ?? 80;
    if (animated && Bun.stringWidth(text) > columns - 1)
      text = `${marker}${completed}/${selected} complete · ${phase} · ${elapsed}s`;
    if (animated && Bun.stringWidth(text) > columns - 1) text = `${completed}/${selected} ${phase}`;
    return text;
  }

  private draw(): void {
    const terminal = this.io.terminal;
    if (this.current && terminal)
      writeStatusLine(terminal, paint(this.status(true), 36, this.errColor));
  }

  private clear(): void {
    if (this.live) writeStatusLine(this.io.terminal);
  }
}
