import { displaySelector, type DisplayOptions } from '../../../display/index.ts';
import { readReport } from '../../../evaluation/report/index.ts';

import {
  buildDisplayOptions,
  validateFlags,
  type CliOptions,
  type Command,
  type CommandContext,
} from '../common/index.ts';

import { viewFlagValues } from './flags.ts';

interface ViewOptions {
  reportPath: string;
  display: DisplayOptions;
}

export class ViewCommand implements Command<ViewOptions> {
  constructor(
    private readonly options: CliOptions,
    private readonly context: CommandContext,
  ) {}

  validateInput(): ViewOptions {
    const flags = validateFlags(this.options, viewFlagValues);

    return { reportPath: flags.view, display: buildDisplayOptions(flags) };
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
