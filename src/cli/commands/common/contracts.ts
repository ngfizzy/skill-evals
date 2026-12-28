import type { TerminalIO } from '../../../display/index.ts';

export interface Command<Input> {
  validateInput(): Input;
  run(input: Input): number | Promise<number>;
}

export interface CliOptions {
  readonly help?: number;
  readonly view?: string;
  readonly list?: boolean;
  readonly [key: string]: unknown;
}

export interface CommandContext {
  io: TerminalIO;
  signal?: AbortSignal;
}
