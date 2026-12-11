import type { TerminalIO } from '../../../display/index.ts';

export interface Command<Input> {
  parseInput(): Input;
  run(input: Input): number | Promise<number>;
}

export interface CommandContext {
  io: TerminalIO;
  signal?: AbortSignal;
}
