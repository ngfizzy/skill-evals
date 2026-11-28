import type { DisplayInput, DisplayOptions, RunDisplay, TerminalIO } from '../common/index.ts';

import { InteractiveRunDisplay, PlainRunDisplay } from './modes/index.ts';

interface RunDisplayProvider {
  open: (
    input: DisplayInput,
    options: DisplayOptions,
    io: TerminalIO,
    onStop: () => void,
    signal: AbortSignal,
  ) => Promise<RunDisplay>;
}

const providers: Record<Exclude<DisplayOptions['ui'], 'auto'>, RunDisplayProvider> = {
  interactive: InteractiveRunDisplay,
  plain: PlainRunDisplay,
};

/** Validate the mode before agent work, and open the display once a report is ready. */
export function selectRunDisplay(
  options: DisplayOptions,
  io: TerminalIO,
  onStop: () => void,
  signal: AbortSignal,
): (input: DisplayInput) => Promise<RunDisplay> {
  const capable =
    !!io.terminal?.stdinTTY && !!io.terminal.stdoutTTY && io.terminal.environment.TERM !== 'dumb';
  if (options.ui === 'interactive' && !capable)
    throw new Error(
      'Interactive UI requires TTY stdin/stdout and TERM other than dumb; use --ui plain',
    );

  const automaticMode = capable ? 'interactive' : 'plain';
  const mode = options.ui === 'auto' ? automaticMode : options.ui;
  const provider = providers[mode];

  return (input) => provider.open(input, options, io, onStop, signal);
}
