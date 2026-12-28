export interface TerminalIO {
  out(text: string): void;
  err(text: string): void;
  terminal?: TerminalCapabilities;
}

export interface TerminalCapabilities {
  stdinTTY?: boolean;
  stdoutTTY: boolean;
  stderrTTY: boolean;
  columns: number;
  environment: Record<string, string | undefined>;
  writeStatus(text: string): void;
}
