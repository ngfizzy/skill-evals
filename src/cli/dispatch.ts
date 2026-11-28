import type { TerminalIO } from '../display/index.ts';
import { message, singleLine } from '../lib/common/index.ts';

import { CommandFactory, type CreateCliAgent } from './commands/index.ts';

export class CliDispatcher {
  private readonly commandFactory: CommandFactory;

  constructor(
    private readonly io: TerminalIO,
    createAgent: CreateCliAgent,
  ) {
    this.commandFactory = new CommandFactory(io, createAgent);
  }

  async execute(args: string[], signal?: AbortSignal): Promise<number> {
    try {
      const command = this.commandFactory.create(args, signal);
      return await command.run();
    } catch (error) {
      this.io.err(`Skill eval error: ${singleLine(message(error))}`);
      return 2;
    }
  }
}
