import type { TerminalIO } from '../../display/index.ts';

import type { AuthArgs } from './auth/flags.ts';
import { AuthCommand } from './auth/index.ts';
import type { CliOptions, Command, CommandContext } from './common/index.ts';
import { EvaluationCommand } from './evaluate/index.ts';
import { HelpCommand } from './help/index.ts';
import { ListCommand } from './list/index.ts';
import { ViewCommand } from './view/index.ts';

export type ParsedArgs = { kind: 'root'; options: CliOptions } | AuthArgs;

export class CommandFactory {
  constructor(private readonly io: TerminalIO) {}

  withCommand<Result>(
    parsed: ParsedArgs,
    use: <Input>(command: Command<Input>) => Result,
    signal?: AbortSignal,
  ): Result {
    const context: CommandContext = { io: this.io, ...(signal && { signal }) };
    if (parsed.kind === 'auth') return use(new AuthCommand(parsed, context));

    const { options } = parsed;
    if (options.help) return use(new HelpCommand(options.help, context));
    if (options.view !== undefined) return use(new ViewCommand(options, context));
    if (options.list) return use(new ListCommand(options, context));

    return use(new EvaluationCommand(options, context));
  }
}
