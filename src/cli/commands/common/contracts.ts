import type { TerminalIO } from '../../../display/index.ts';

export interface Runnable {
  run(): number | Promise<number>;
}

export interface CommandContext {
  io: TerminalIO;
  signal?: AbortSignal;
}

export interface CommandProvider<Input, Context extends CommandContext = CommandContext> {
  fromInput: (input: Input, context: Context) => Runnable;
}
