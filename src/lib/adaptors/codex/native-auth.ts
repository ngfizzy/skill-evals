import { spawn } from 'node:child_process';

import { LineBuffer } from '../../runtime/process/lines.ts';

import { CodexError } from './errors.ts';
import { loginUrl } from './login-url.ts';
import { AUDITED_CODEX_VERSION_OUTPUT } from './version.ts';

const VERSION_PROBE_TIMEOUT_MS = 20_000;

const NATIVE_AUTH_CONFIG = [
  '-c',
  'cli_auth_credentials_store="file"',
  '-c',
  'forced_login_method="chatgpt"',
];

type LoginUrlSink = (url: string) => void;

const MAX_NATIVE_OUTPUT_BYTES = 2_097_152;

interface NativeAuthOptions {
  executable: string;
  directory: string;
  env: NodeJS.ProcessEnv;
  // Passed to the child as fd 3 so the native process holds the lock for its whole lifetime.
  lockFd: number;
  timeoutMs: number;
  onLoginUrl: LoginUrlSink;
}

interface NativeAuthCommand extends Omit<NativeAuthOptions, 'onLoginUrl'> {
  args: string[];
  onLoginUrl?: LoginUrlSink;
}

interface NativeAuthResult {
  code: number | null;
  stdout: string;
}

// Runs the audited native Codex executable inside an isolated context with the lease inherited.
export class NativeAuthSession {
  constructor(private readonly options: NativeAuthOptions) {}

  async verifyRuntime(): Promise<void> {
    const version = await this.runNative(['--version'], VERSION_PROBE_TIMEOUT_MS);

    if (version.code !== 0 || version.stdout.trim() !== AUDITED_CODEX_VERSION_OUTPUT)
      throw new CodexError('unsupported-runtime');
  }

  async run(operation: 'login' | 'logout'): Promise<void> {
    const result = await this.runNative(
      [...NATIVE_AUTH_CONFIG, operation],
      this.options.timeoutMs,
      this.options.onLoginUrl,
    );
    if (result.code !== 0) throw new CodexError('operation-failed');
  }

  private runNative(args: string[], timeoutMs: number, onLoginUrl?: LoginUrlSink) {
    const { executable, directory, env, lockFd } = this.options;
    return runNativeAuth({
      executable,
      directory,
      env,
      lockFd,
      args,
      timeoutMs,
      ...(onLoginUrl ? { onLoginUrl } : {}),
    });
  }
}

type OutputStream = 'stdout' | 'stderr';

function runNativeAuth(command: NativeAuthCommand): Promise<NativeAuthResult> {
  return new Promise((resolve, reject) => {
    const child = spawn(command.executable, command.args, {
      cwd: command.directory,
      env: command.env,
      stdio: ['ignore', 'pipe', 'pipe', command.lockFd],
    });

    const output = new NativeOutput(command.onLoginUrl);
    let failed = false;

    const fail = () => {
      failed = true;
      child.kill('SIGKILL');
      // Let the launcher exit so its parent's supervisor kills pipe-holding descendants.
      reject(new CodexError('operation-failed'));
    };

    const receive = (chunk: Buffer, stream: OutputStream) => {
      try {
        output.receive(chunk, stream);
      } catch {
        fail();
      }
    };

    child.stdout!.on('data', (chunk: Buffer) => receive(chunk, 'stdout'));
    child.stderr!.on('data', (chunk: Buffer) => receive(chunk, 'stderr'));
    child.once('error', fail);

    const timer = setTimeout(fail, command.timeoutMs);

    child.once('close', (code) => {
      clearTimeout(timer);
      try {
        if (failed) throw new CodexError('operation-failed');
        resolve({ code, stdout: output.finish() });
      } catch {
        reject(new CodexError('operation-failed'));
      }
    });
  });
}

// Collects stdout and announces login URLs from complete lines on either stream.
// Native diagnostics are scanned for the URL only and never retained.
class NativeOutput {
  private readonly decoders = {
    stdout: new TextDecoder('utf-8', { fatal: true }),
    stderr: new TextDecoder('utf-8'),
  };

  private readonly stdout: string[] = [];
  private readonly lines: Record<OutputStream, LineBuffer> = {
    stdout: new LineBuffer(),
    stderr: new LineBuffer(),
  };

  private bytes = 0;
  private announcedUrl: string | undefined;

  constructor(private readonly onLoginUrl?: LoginUrlSink) {}

  // Throws when output exceeds its bound or stdout is not valid UTF-8.
  receive(chunk: Buffer, stream: OutputStream): void {
    this.bytes += chunk.length;
    if (this.bytes > MAX_NATIVE_OUTPUT_BYTES) throw new CodexError('operation-failed');

    this.decode(chunk, stream);
  }

  private decode(chunk: Buffer | undefined, stream: OutputStream): void {
    const text = this.decoders[stream].decode(chunk, { stream: chunk !== undefined });

    if (stream === 'stdout') this.stdout.push(text);

    for (const line of this.lines[stream].push(text)) this.announce(line);
  }

  finish(): string {
    this.decode(undefined, 'stdout');
    this.decode(undefined, 'stderr');
    this.announce(this.lines.stdout.remainder);
    this.announce(this.lines.stderr.remainder);

    return this.stdout.join('');
  }

  private announce(text: string): void {
    const url = loginUrl(text);
    if (!url || url === this.announcedUrl) return;

    this.announcedUrl = url;
    this.onLoginUrl?.(url);
  }
}
