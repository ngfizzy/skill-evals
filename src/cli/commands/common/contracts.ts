import type { TerminalIO } from '../../../display/index.ts';

export interface Runnable {
  run(): number | Promise<number>;
}

export interface CommandContext {
  io: TerminalIO;
  signal?: AbortSignal;
}

export interface CommandProvider<Input> {
  fromInput: (input: Input, context: CommandContext) => Runnable;
}
