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
    const { options, io } = this;
    const signal = this.signal ?? new AbortController().signal;

    const { path } = options;
    const openDisplay = selectRunDisplay(options, io, () => {}, signal);
    const report = await readReport(path);

    await withRunDisplay(
      () => openDisplay({ initialCheckpoint: report, entries: report.results, path, replay: true }),
      io,
      () => report,
    );
    return signal.aborted ? 2 : 0;
  }
}
