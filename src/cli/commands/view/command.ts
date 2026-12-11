import { displaySelector, type DisplayOptions } from '../../../display/index.ts';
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

  async run({ reportPath, display: options }: ViewOptions): Promise<number> {
    const { io } = this.context;
    const signal = this.context.signal ?? new AbortController().signal;

    const display = displaySelector.select(options.ui, io.terminal);
    const report = await readReport(reportPath);

    const runner = await display.open(
      { kind: 'replay', path: reportPath, report },
      options,
      io,
      signal,
    );
    await runner.run(() => report);

    return signal.aborted ? 2 : 0;
  }
}
