import { parseArgs } from 'node:util';

import type { TerminalIO } from '../../display/index.ts';

import { AuthCommand } from './auth/index.ts';
import type { CommandContext, CommandProvider, Runnable } from './common/index.ts';
import {
  EvaluationCommand,
  type CreateCliAgent,
  type EvaluationCommandContext,
} from './evaluate/index.ts';
import { HelpCommand, helpFlags } from './help/index.ts';
import { ListCommand } from './list/index.ts';
import { ViewCommand } from './view/index.ts';

export class CommandFactory {
  constructor(
    private readonly io: TerminalIO,
    private readonly createAgent: CreateCliAgent,
  ) {}

  create(args: string[], signal?: AbortSignal): Runnable {
    const context: CommandContext = { io: this.io, ...(signal && { signal }) };
    if (args[0] === 'auth') return commands.auth.fromInput(args.slice(1), context);

    const mode = CommandFactory.selectCommandMode(args);
    if (mode !== 'evaluate') return commands[mode].fromInput(args, context);

    return commands.evaluate.fromInput(args, {
      ...context,
      createAgent: (agentOptions) => this.createAgent(agentOptions),
    });
  }

  private static selectCommandMode(
    args: readonly string[],
  ): Exclude<keyof typeof commands, 'auth'> {
    const { tokens } = parseArgs({
      args,
      options: helpFlags,
      strict: false,
      allowPositionals: true,
      tokens: true,
    });

    // The command parser validates values and reports malformed arguments.
    const optionNames = new Set(
      tokens.flatMap((token) => (token.kind === 'option' ? [token.name] : [])),
    );
    if (optionNames.has('help')) return 'help';
    if (optionNames.has('view')) return 'view';
    if (optionNames.has('list')) return 'list';
    return 'evaluate';
  }
}

const commands = {
  auth: AuthCommand,
  help: HelpCommand,
  view: ViewCommand,
  list: ListCommand,
  evaluate: EvaluationCommand,
} satisfies {
  auth: CommandProvider<readonly string[]>;
  help: CommandProvider<readonly string[]>;
  view: CommandProvider<readonly string[]>;
  list: CommandProvider<readonly string[]>;
  evaluate: CommandProvider<readonly string[], EvaluationCommandContext>;
};
