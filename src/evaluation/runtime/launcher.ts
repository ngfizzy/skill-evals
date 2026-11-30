import { mkdir, realpath } from 'node:fs/promises';
import { join } from 'node:path';

import { AuthCleanup } from '../../auth/credentials/cleanup.ts';
import { CredentialLock } from '../../auth/credentials/lock.ts';
import { AuthStore } from '../../auth/credentials/store.ts';
import { createAuthContext } from '../../auth/runtime/context.ts';
import { ProcessGuardian, retryTeardown } from '../../lib/runtime/process/guardian.ts';

import { codexTransport } from './codex-transport.ts';
import {
  CLEANUP_NOTICE,
  EvalError,
  evalErrorCode,
  launchSchema,
  MAX_CALL_INPUT,
  readText,
  type LaunchRequest,
  type Turn,
} from './protocol.ts';
import type { EvaluationTransport } from './transport.ts';

class EvaluationLauncher {
  private readonly controller = new AbortController();
  private readonly guardian: ProcessGuardian;
  private cleanupReported = false;

  constructor(
    private readonly parent: number,
    private readonly workspace: string,
    private readonly transport: EvaluationTransport,
  ) {
    this.guardian = new ProcessGuardian(parent);
  }

  async run(): Promise<void> {
    const cancel = () => this.controller.abort();
    const signal = this.controller.signal;

    const watchParent = setInterval(() => {
      if (!this.guardian.hasParent()) cancel();
    }, 25);
    process.on('SIGINT', cancel);
    process.on('SIGTERM', cancel);
    process.stdout.on('error', cancel);
    if (!this.guardian.hasParent() || this.parent <= 1) cancel();

    let request: LaunchRequest | undefined;

    try {
      request = launchSchema.parse(JSON.parse(await readText(process.stdin, MAX_CALL_INPUT)));
      const response = await this.execute(request, signal);

      if (!this.cleanupReported) process.stdout.write(JSON.stringify({ response }));
    } catch (error) {
      if (!this.cleanupReported)
        process.stdout.write(JSON.stringify({ error: evalErrorCode(error) }));
    } finally {
      clearInterval(watchParent);
      if (request && !this.guardian.hasParent()) {
        // The CLI normally reclaims workspaces for requests that never owned a context.
        await CredentialLock.finishWorkspace(request.store, this.workspace).catch(() => {});
      }
    }
  }

  private async execute(request: LaunchRequest, signal: AbortSignal): Promise<string> {
    const { adapter, executable, store, turn } = request;
    const lease = await CredentialLock.acquire(store, signal);
    let claimed = false;

    try {
      const credentials = new AuthStore(store);
      const before = await credentials.evaluationIdentity();
      if (!before) throw new EvalError('login-required');
      if (!turn)
        return await this.transport.preflight({ adapter, executable }, this.workspace, signal);

      await AuthCleanup.begin(store, this.workspace);
      await AuthCleanup.prepareGuardian(store, this.workspace);
      await AuthCleanup.claim(store, this.workspace);
      claimed = true;

      try {
        return await this.turn(request, turn, lease.fd, signal);
      } finally {
        await credentials.verifyEvaluationIdentity(before);
      }
    } finally {
      if (claimed)
        await retryTeardown(AuthCleanup.guardianCleanup(store, this.workspace, true), () =>
          this.reportCleanup(),
        );
      await lease.release();
    }
  }

  private async turn(
    request: LaunchRequest,
    turn: Turn,
    lease: number,
    signal: AbortSignal,
  ): Promise<string> {
    const { adapter, executable, store, timeoutMs } = request;
    const context = await createAuthContext(store, this.workspace);
    const work = join(context.directory, 'work');
    const temp = join(context.directory, 'tmp');

    await mkdir(work, { mode: 0o700 });
    await mkdir(temp, { mode: 0o700 });

    await context.verifyLink();

    try {
      return await this.transport.turn(
        { adapter, executable, timeoutMs },
        turn,
        {
          workspace: this.workspace,
          contextDirectory: context.directory,
          workDirectory: work,
          env: { ...context.env, TMPDIR: temp },
          guardian: this.guardian,
          lease,
          onTeardownFailure: () => this.reportCleanup(),
        },
        signal,
      );
    } finally {
      await context.verifyLink();
    }
  }

  private reportCleanup(): void {
    if (this.cleanupReported) return;
    this.cleanupReported = true;
    process.stdout.write(CLEANUP_NOTICE);
  }
}

if (import.meta.main) {
  // The parent creates this private short-path workspace before spawning.
  const workspace = await realpath(process.cwd());
  await new EvaluationLauncher(Number(process.argv[2]), workspace, codexTransport).run();
}
