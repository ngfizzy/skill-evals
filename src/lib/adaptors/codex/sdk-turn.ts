import { writeFile } from 'node:fs/promises';
import { createServer, type Socket } from 'node:net';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

import { z } from 'zod';

import { containedPath, readBounded } from '../../common/index.ts';
import {
  MAX_OUTPUT,
  MAX_TIMER_DELAY_MS,
  type ProcessOptions,
} from '../../runtime/process/index.ts';

import { CodexError } from './errors.ts';
import { MAX_SDK_INPUT, MAX_SDK_RESULT, sdkResultSchema, type CodexTurn } from './sdk-protocol.ts';

const BRIDGE = fileURLToPath(new URL('./sdk-bridge.ts', import.meta.url));
const bridgeRequestSchema = z.strictObject({ args: z.array(z.string()), prompt: z.string() });

type NativeTurn = (schemaPath: string | undefined, signal: AbortSignal) => Promise<string>;

export type RunSdkWorker = (bridgeExecutable: string, options: ProcessOptions) => Promise<string>;

interface SdkTurnOptions {
  workspace: string;
  turn: CodexTurn;
  timeoutMs: number;
  signal: AbortSignal;
  nativeTurn: NativeTurn;
  runWorker: RunSdkWorker;
  workerEnv: NodeJS.ProcessEnv;
}

export async function runSdkTurn({
  workspace,
  turn,
  timeoutMs,
  signal,
  nativeTurn,
  runWorker,
  workerEnv,
}: SdkTurnOptions): Promise<string> {
  const bridge = await SdkBridge.open(workspace, turn, nativeTurn, signal);

  try {
    const output = await runWorker(bridge.executable, {
      input: JSON.stringify(turn),
      directory: workspace,
      env: { ...workerEnv, SKILL_EVALS_BRIDGE_SOCKET: bridge.path },
      // Allow the native deadline to fire and propagate its reason first.
      timeoutMs: Math.min(timeoutMs + 5000, MAX_TIMER_DELAY_MS),
      signal: bridge.signal,
      outputLimits: { stdout: MAX_SDK_RESULT, stderr: MAX_OUTPUT },
    });

    const result = sdkResultSchema.parse(JSON.parse(output));
    if (bridge.failure) throw bridge.failure;
    if ('error' in result) throw new CodexError(result.error);
    if (!bridge.completed) throw new CodexError('invalid-output');

    return result.response;
  } catch (error) {
    throw bridge.failure ?? error;
  } finally {
    await bridge.close();
  }
}

class SdkBridge {
  private readonly controller = new AbortController();
  private readonly server = createServer({ allowHalfOpen: true }, (socket) => this.accept(socket));
  private readonly sockets = new Set<Socket>();

  private request?: Promise<void>;
  private closed = false;
  completed = false;
  failure?: Error;

  private constructor(
    private readonly workspace: string,
    private readonly turn: CodexTurn,
    private readonly nativeTurn: NativeTurn,
    private readonly parentSignal: AbortSignal,
  ) {}

  get path(): string {
    return join(this.workspace, 'bridge.sock');
  }

  get executable(): string {
    return join(this.workspace, 'bridge');
  }

  get signal(): AbortSignal {
    return this.controller.signal;
  }

  static async open(
    workspace: string,
    turn: CodexTurn,
    nativeTurn: NativeTurn,
    signal: AbortSignal,
  ): Promise<SdkBridge> {
    const bridge = new SdkBridge(workspace, turn, nativeTurn, signal);
    await writeFile(
      bridge.executable,
      `#!/bin/sh\nexec ${quote(process.execPath)} --no-env-file --no-install ${quote(BRIDGE)} "$@"\n`,
      { flag: 'wx', mode: 0o700 },
    );

    await new Promise<void>((resolve, reject) => {
      bridge.server.on('error', (error) => {
        reject(error);
        bridge.cancel();
      });
      bridge.server.listen(bridge.path, resolve);
    });

    signal.addEventListener('abort', bridge.cancel, { once: true });
    if (signal.aborted) bridge.cancel();

    return bridge;
  }

  async close(): Promise<void> {
    this.closed = true;
    this.parentSignal.removeEventListener('abort', this.cancel);
    this.cancel();
    for (const socket of this.sockets) socket.destroy();

    await Promise.all([
      this.request,
      new Promise<void>((resolve) => this.server.close(() => resolve())),
    ]);
  }

  private readonly cancel = () => this.controller.abort();

  private accept(socket: Socket): void {
    if (this.request || this.closed || this.signal.aborted) {
      socket.destroy();
      return;
    }

    this.sockets.add(socket);
    socket.on('error', () => this.cancel());
    socket.once('close', () => {
      this.sockets.delete(socket);
      if (!this.completed) this.cancel();
    });

    this.request = this.dispatch(socket);
  }

  private async dispatch(socket: Socket): Promise<void> {
    try {
      const request = bridgeRequestSchema.parse(JSON.parse(await readRequest(socket)));
      const schemaPath = await this.validateRequest(request);
      this.signal.throwIfAborted();

      const events = await this.nativeTurn(schemaPath, this.signal);
      this.completed = true;
      socket.end(events);
    } catch (error) {
      this.failure = error instanceof Error ? error : new CodexError('invalid-output');
      socket.end();
    }
  }

  private async validateRequest(
    request: z.infer<typeof bridgeRequestSchema>,
  ): Promise<string | undefined> {
    const { args, prompt } = request;
    const { model, effort, schema } = this.turn;
    const expected = ['exec', '--experimental-json', '--model', model];
    let schemaPath: string | undefined;

    if (schema !== undefined) {
      if (args[4] !== '--output-schema' || !args[5]) throw new CodexError('invalid-output');

      schemaPath = await containedPath(args[5], this.workspace);
      if ((await readBounded(schemaPath, MAX_SDK_INPUT)) !== JSON.stringify(schema))
        throw new CodexError('invalid-output');

      expected.push('--output-schema', args[5]);
    }

    expected.push('--config', `model_reasoning_effort="${effort}"`);
    if (JSON.stringify(args) !== JSON.stringify(expected) || prompt !== this.turn.prompt)
      throw new CodexError('invalid-output');

    return schemaPath;
  }
}

function quote(value: string): string {
  return "'" + value.replaceAll("'", "'\"'\"'") + "'";
}

function readRequest(socket: Socket): Promise<string> {
  return new Promise((resolve, reject) => {
    let bytes = 0;
    const parts: Buffer[] = [];

    const closed = () => finish(new CodexError('invalid-output'));
    const finish = (error?: CodexError) => {
      socket.off('data', consume);
      socket.off('close', closed);
      if (error) reject(error);
      else {
        try {
          resolve(new TextDecoder('utf-8', { fatal: true }).decode(Buffer.concat(parts)));
        } catch {
          reject(new CodexError('invalid-output'));
        }
      }
    };
    const consume = (chunk: Buffer) => {
      bytes += chunk.length;
      if (bytes > MAX_SDK_INPUT) return finish(new CodexError('output-limit'));

      const newline = chunk.indexOf(10);
      if (newline === -1) parts.push(chunk);
      else if (newline !== chunk.length - 1) finish(new CodexError('invalid-output'));
      else {
        parts.push(chunk.subarray(0, newline));
        finish();
      }
    };

    socket.on('data', consume);
    socket.once('close', closed);
  });
}
