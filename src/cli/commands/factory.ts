import { parseArgs } from 'node:util';

import type { TerminalIO } from '../../display/index.ts';

import { AuthCommand } from './auth/index.ts';
import { ParseError, type Command, type CommandContext } from './common/index.ts';
import { EvaluationCommand } from './evaluate/index.ts';
import { HelpCommand, helpFlags } from './help/index.ts';
import { ListCommand } from './list/index.ts';
import { ViewCommand } from './view/index.ts';

export class CommandFactory {
  constructor(private readonly io: TerminalIO) {}

  withCommand<Result>(
    args: readonly string[],
    use: <Input>(command: Command<Input>) => Result,
    signal?: AbortSignal,
  ): Result {
    const context: CommandContext = { io: this.io, ...(signal && { signal }) };
    if (args[0] === 'auth') return use(new AuthCommand(args.slice(1), context));

    const { tokens } = parseArgs({
      args,
      options: helpFlags,
      strict: false,
      allowPositionals: true,
      tokens: true,
    });

    const first = tokens[0];
    if (first?.kind === 'positional' && first.index === 0) {
      throw new ParseError(`Unknown command '${first.value}'`);
    }

    // The command parser validates values and reports malformed arguments.
    const optionNames = new Set(
      tokens.flatMap((token) => (token.kind === 'option' ? [token.name] : [])),
    );
    if (optionNames.has('help')) return use(new HelpCommand(args, context));
    if (optionNames.has('view')) return use(new ViewCommand(args, context));
    if (optionNames.has('list')) return use(new ListCommand(args, context));
    return use(new EvaluationCommand(args, context));
  }
}
