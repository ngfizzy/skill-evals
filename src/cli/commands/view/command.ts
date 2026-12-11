import { selectRunDisplay, withRunDisplay, type DisplayOptions } from '../../../display/index.ts';
import { readReport } from '../../../evaluation/report/index.ts';

import {
  buildDisplayOptions,
  displayFlagValues,
  ParseError,
  readFlags,
  validateFlagValues,
  type Command,
  type CommandContext,
} from '../common/index.ts';

import { viewFlags } from './flags.ts';

interface ViewOptions {
  reportPath: string;
  display: DisplayOptions;
}

export class ViewCommand implements Command<ViewOptions> {
  constructor(
    private readonly args: readonly string[],
    private readonly context: CommandContext,
  ) {}

  parseInput(): ViewOptions {
    const flags = readFlags(this.args, viewFlags);
    const values = validateFlagValues(flags, displayFlagValues);

    if (!flags.view) throw new ParseError('--view requires a report path');

    return {
      reportPath: flags.view,
      display: buildDisplayOptions(values, flags['full-input']),
    };
  }

  async run({ reportPath, display }: ViewOptions): Promise<number> {
    const { io } = this.context;
    const signal = this.context.signal ?? new AbortController().signal;

    const openDisplay = selectRunDisplay(display, io, signal);
    const report = await readReport(reportPath);

    await withRunDisplay(
      () => openDisplay({ kind: 'replay', path: reportPath, report }),
      io,
      () => report,
    );

    return signal.aborted ? 2 : 0;
  }
}
