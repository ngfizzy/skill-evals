import { selectRunDisplay, withRunDisplay, type TerminalIO } from '../../../display/index.ts';
import { readReport } from '../../../evaluation/report/index.ts';

import type { CommandContext, Runnable } from '../common/index.ts';

import { parseViewOptions, type ViewOptions } from './parser.ts';

export class ViewCommand implements Runnable {
  private constructor(
    private readonly options: ViewOptions,
    private readonly io: TerminalIO,
    private readonly signal?: AbortSignal,
  ) {}

  static fromInput(args: readonly string[], { io, signal }: CommandContext): ViewCommand {
    return new ViewCommand(parseViewOptions(args), io, signal);
  }

  async run(): Promise<number> {
    const { reportPath, display } = this.options;
    const signal = this.signal ?? new AbortController().signal;

    const openDisplay = selectRunDisplay(display, this.io, signal);
    const report = await readReport(reportPath);

    await withRunDisplay(
      () => openDisplay({ kind: 'replay', path: reportPath, report }),
      this.io,
      () => report,
    );

    return signal.aborted ? 2 : 0;
  }
}
