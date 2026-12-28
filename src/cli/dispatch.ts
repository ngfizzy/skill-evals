import { Command } from 'commander';

import type { TerminalIO } from '../display/index.ts';
import { message, singleLine } from '../lib/common/index.ts';

import { registerAuthCommand } from './commands/auth/flags.ts';
import { registerCatalogFlags } from './commands/common/catalog.ts';
import type { CliOptions } from './commands/common/contracts.ts';
import { registerDisplayFlags } from './commands/common/display.ts';
import { registerSelectors } from './commands/common/parse.ts';
import { ParseError } from './commands/common/parse-error.ts';
import { registerEvaluationFlags } from './commands/evaluate/flags.ts';
import { helpSelector } from './commands/help/flags.ts';
import { CommandFactory, type ParsedArgs } from './commands/index.ts';
import { listSelector } from './commands/list/flags.ts';
import { viewSelector } from './commands/view/flags.ts';

export class CliDispatcher {
  private readonly commandFactory: CommandFactory;

  constructor(private readonly io: TerminalIO) {
    this.commandFactory = new CommandFactory(io);
  }

  async execute(args: string[], signal?: AbortSignal): Promise<number> {
    try {
      return await this.commandFactory.withCommand(
        CliDispatcher.parseCli(args),
        (command) => {
          const input = command.validateInput();
          return command.run(input);
        },
        signal,
      );
    } catch (error) {
      this.io.err(`Skill eval error: ${singleLine(message(error))}`);
      return 2;
    }
  }

  static parseCli(args: readonly string[]): ParsedArgs {
    const program = new Command('skill-evals')
      .helpOption(false)
      .helpCommand(false)
      .enablePositionalOptions()
      .hook('preSubcommand', (root, command) => {
        // Positional options leave the subcommand and its arguments untouched.
        // Any consumed prefix (including --) means the subcommand was not first.
        if (root.args.length !== args.length)
          throw new ParseError(`${command.name()} must be the first argument`);
      })
      .configureOutput({ writeOut: () => {}, writeErr: () => {} })
      .exitOverride((error) => {
        throw new ParseError(error.message.replace(/^error: /, ''), { cause: error });
      });

    registerCatalogFlags(program);
    registerDisplayFlags(program);
    registerEvaluationFlags(program);
    registerSelectors(program, [viewSelector(), listSelector(), helpSelector()]);

    let result: ParsedArgs | undefined;
    program.action((options: CliOptions) => {
      result = { kind: 'root', options };
    });
    registerAuthCommand(program, (auth) => {
      result = auth;
    });

    program.parse(args, { from: 'user' });
    if (!result) throw new ParseError('No command selected');

    return result;
  }
}
