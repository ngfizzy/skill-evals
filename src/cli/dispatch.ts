import type { TerminalIO } from '../display/index.ts';
import { message, singleLine } from '../lib/common/index.ts';

import { CommandFactory } from './commands/index.ts';

export class CliDispatcher {
  private readonly commandFactory: CommandFactory;

  constructor(private readonly io: TerminalIO) {
    this.commandFactory = new CommandFactory(io);
  }

  async execute(args: string[], signal?: AbortSignal): Promise<number> {
    try {
      return await this.commandFactory.withCommand(
        args,
        (command) => {
          const input = command.parseInput();
          return command.run(input);
        },
        signal,
      );
    } catch (error) {
      this.io.err(`Skill eval error: ${singleLine(message(error))}`);
      return 2;
    }
  }
}
