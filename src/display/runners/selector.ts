import type {
  DisplayOptions,
  LiveDisplayInput,
  ReplayDisplayInput,
  DisplayRunner,
  TerminalCapabilities,
  TerminalIO,
} from '../common/index.ts';

import { InteractiveDisplayRunner, PlainDisplayRunner } from './modes/index.ts';

interface DisplayProvider {
  open(
    input: LiveDisplayInput,
    options: DisplayOptions,
    io: TerminalIO,
    signal: AbortSignal,
    onStop: () => void,
  ): Promise<DisplayRunner>;
  open(
    input: ReplayDisplayInput,
    options: DisplayOptions,
    io: TerminalIO,
    signal: AbortSignal,
  ): Promise<DisplayRunner>;
}

type DisplayProviders = Readonly<Record<Exclude<DisplayOptions['ui'], 'auto'>, DisplayProvider>>;

class DisplaySelector {
  constructor(private readonly providers: DisplayProviders) {}

  select(ui: DisplayOptions['ui'], terminal?: TerminalCapabilities): DisplayProvider {
    const capable =
      !!terminal?.stdinTTY && !!terminal.stdoutTTY && terminal.environment.TERM !== 'dumb';
    if (ui === 'interactive' && !capable)
      throw new Error(
        'Interactive UI requires TTY stdin/stdout and TERM other than dumb; use --ui plain',
      );

    const automaticMode = capable ? 'interactive' : 'plain';
    return this.providers[ui === 'auto' ? automaticMode : ui];
  }
}

export const displaySelector = new DisplaySelector({
  interactive: InteractiveDisplayRunner,
  plain: PlainDisplayRunner,
});
