import { selectRunDisplay, withRunDisplay, type TerminalIO } from '../../display/index.ts';
import { readReport } from '../../evaluation/report/index.ts';

import type { ViewOptions } from '../options/index.ts';

import type { Runnable } from './runnable.ts';

export class ViewCommand implements Runnable {
  constructor(
    private readonly options: ViewOptions,
    private readonly io: TerminalIO,
    private readonly signal?: AbortSignal,
  ) {}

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
