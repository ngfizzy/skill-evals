import type { EventEmitter } from 'node:events';

import { CodexAgent } from '../evaluation/runtime/codex-agent.ts';

import { consoleIO } from './console-io.ts';
import { CliDispatcher } from './dispatch.ts';

export async function runCli(args: string[]): Promise<number> {
  const controller = new AbortController();
  const interrupt = (): void => controller.abort();

  // Bun narrows the process listener types. Keep the runtime process methods.
  const processEvents: EventEmitter = process;
  processEvents.on('SIGINT', interrupt);
  processEvents.on('SIGTERM', interrupt);

  try {
    const cli = new CliDispatcher(
      consoleIO,
      ({ codex, timeout, adapter }) => new CodexAgent(codex, timeout, adapter),
    );
    return await cli.execute(args, controller.signal);
  } finally {
    processEvents.off('SIGINT', interrupt);
    processEvents.off('SIGTERM', interrupt);
  }
}
