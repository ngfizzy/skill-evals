import { spawn, type ChildProcess } from 'node:child_process';
import type { Readable, Writable } from 'node:stream';
import { fileURLToPath } from 'node:url';

import { ProcessGuardian } from '../../runtime/process/guardian.ts';
import { MAX_OUTPUT, MAX_TIMER_DELAY_MS } from '../../runtime/process/index.ts';

import { CodexError } from './errors.ts';

const GATE = fileURLToPath(new URL('./native-gate.ts', import.meta.url));
const DRAIN_MS = 1_000;
const WATCHDOG_GRACE_MS = 1_000;

interface NativeTurnOptions {
  guardian: ProcessGuardian;
  executable: string;
  args: string[];
  prompt: string;
  directory: string;
  env: NodeJS.ProcessEnv;
  lease: number;
  timeoutMs: number;
  signal: AbortSignal;
  onTeardownFailure: () => void;
}

export async function runNativeTurn(options: NativeTurnOptions): Promise<string> {
  const { guardian, directory, env, executable, args, lease, timeoutMs, signal } = options;
  const output = new NativeTurnOutput(() => guardian.stop());
  const abort = () => guardian.stop();

  signal.addEventListener('abort', abort, { once: true });
  if (signal.aborted) abort();

  try {
    const result = await guardian.run({
      env,
      spawn: () => {
        const child = spawn(
          process.execPath,
          [
            '--no-env-file',
            '--no-install',
            GATE,
            String(process.pid),
            String(Math.min(timeoutMs + WATCHDOG_GRACE_MS, MAX_TIMER_DELAY_MS)),
            executable,
            ...args,
          ],
          {
            cwd: directory,
            env,
            stdio: ['pipe', 'pipe', 'pipe', lease, 'pipe', 'pipe'],
          },
        );
        output.attach(child);
        return child;
      },
      authorize: (child) => {
        // The guardian has established the native group under its own live PID.
        // Only this inherited pipe can release the waiting gate.
        const gate = child.stdio[4] as Writable;
        gate.on('error', () => output.fail('operation-failed'));
        child.stdin!.on('error', () => {});
        child.stdin!.end(options.prompt);
        gate.end(Buffer.of(1));
      },
      timeoutMs,
      onTeardownFailure: options.onTeardownFailure,
    });

    await output.drain(result.closed);
    if (output.failure) throw output.failure;
    if (signal.aborted) throw new CodexError('interrupted');
    if (result.interrupted) throw new CodexError('timed-out');

    return output.finish();
  } finally {
    signal.removeEventListener('abort', abort);
    output.dispose();
  }
}

class NativeTurnOutput {
  private bytes = 0;
  private stdout: string[] = [];
  private stderr: Buffer[] = [];
  private readonly decoder = new TextDecoder('utf-8', { fatal: true });

  private child?: ChildProcess;
  private nativeCode?: number;
  private status?: Readable;
  failure?: CodexError;

  constructor(private readonly stop: () => void) {}

  attach(child: ChildProcess): void {
    this.child = child;
    child.stdout!.on('data', (bytes: Buffer) => this.consume(bytes, true));
    child.stderr!.on('data', (bytes: Buffer) => this.consume(bytes, false));

    // Bun's ChildProcess type lists only two extra descriptors; spawn supports more.
    const status = [...child.stdio][5];
    if (!status || !('read' in status)) return this.fail('operation-failed');

    this.status = status;
    status.on('error', () => this.fail('operation-failed'));
    status.on('data', (bytes: Buffer) => {
      if (bytes.length !== 1 || this.nativeCode !== undefined) return this.fail('invalid-output');

      this.nativeCode = bytes[0]!;
      this.stop();
    });
  }

  fail(code: CodexError['code']): void {
    this.failure ??= new CodexError(code);
    this.stop();
  }

  async drain(closed: Promise<void> | undefined): Promise<void> {
    if (!closed) return;

    let timer: ReturnType<typeof setTimeout> | undefined;
    try {
      await Promise.race([
        closed,
        new Promise<never>((_, reject) => {
          timer = setTimeout(() => reject(new CodexError('invalid-output')), DRAIN_MS);
        }),
      ]);
    } finally {
      clearTimeout(timer);
    }
  }

  dispose(): void {
    this.child?.stdin?.destroy();
    this.child?.stdout?.destroy();
    this.child?.stderr?.destroy();
    this.child?.stdio[4]?.destroy();
    this.status?.destroy();
  }

  finish(): string {
    let events: string;
    try {
      events = this.stdout.join('') + this.decoder.decode();
    } catch {
      throw new CodexError('invalid-output');
    }

    if (this.nativeCode !== 0) {
      const diagnostics = Buffer.concat(this.stderr).toString('utf8');
      // This exact sentence prefix comes from the audited Codex refresh failure variants.
      if (
        /Your access token could not be refreshed[^\r\n]*Please log out and sign in again\./u.test(
          events + diagnostics,
        )
      )
        throw new CodexError('login-required');
      throw new CodexError('turn-failed');
    }

    return events;
  }

  private consume(bytes: Buffer, stdout: boolean): void {
    if (this.failure) return;

    this.bytes += bytes.byteLength;
    if (this.bytes > MAX_OUTPUT) return this.fail('output-limit');

    try {
      if (stdout) this.stdout.push(this.decoder.decode(bytes, { stream: true }));
      else this.stderr.push(bytes);
    } catch {
      this.fail('invalid-output');
    }
  }
}
