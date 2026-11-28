import type { TerminalIO } from '../../display/index.ts';

import { parseOptions } from '../options/index.ts';

import { AuthCommand } from './auth.ts';
import { EvaluationCommand, type CreateCliAgent } from './evaluate.ts';
import { HelpCommand } from './help.ts';
import { ListCommand } from './list.ts';
import type { Runnable } from './runnable.ts';
import { ViewCommand } from './view.ts';

export class CommandFactory {
  constructor(
    private readonly io: TerminalIO,
    private readonly createAgent: CreateCliAgent,
  ) {}

  create(args: string[], signal?: AbortSignal): Runnable {
    if (args[0] === 'auth') return new AuthCommand(args.slice(1), this.io, signal);

    const options = parseOptions(args);
    switch (options.mode) {
      case 'help':
        return new HelpCommand(this.io);
      case 'view':
        return new ViewCommand(options, this.io, signal);
      case 'list':
        return new ListCommand(options, this.io, signal);
      case 'evaluate':
        return new EvaluationCommand(
          options,
          this.io,
          (agentOptions) => this.createAgent(agentOptions),
          signal,
        );
    }
  }
}
