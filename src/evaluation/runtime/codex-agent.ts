import { resolve } from 'node:path';

import { AuthError } from '../../auth/contracts/errors.ts';
import { codexArguments } from '../../lib/adaptors/codex/arguments.ts';
import { CodexError } from '../../lib/adaptors/codex/errors.ts';
import { packagedCodexExecutable, packagedLauncher } from '../../lib/adaptors/codex/packaged.ts';
import {
  AUDITED_CODEX_VERSION,
  AUDITED_CODEX_VERSION_OUTPUT,
} from '../../lib/adaptors/codex/version.ts';

import type { Agent, AgentRequest } from '../common/agent.ts';
import { EvaluationAgentLaunch } from './agent-launch.ts';
import { EvalError, type LaunchRequest } from './protocol.ts';

export type Adapter = LaunchRequest['adapter'];

export class CodexAgent implements Agent {
  private readonly launch: EvaluationAgentLaunch;
  version = '';

  constructor(
    private readonly executable: string | undefined,
    timeout: number,
    private readonly adapter: Adapter = 'cli',
  ) {
    this.launch = new EvaluationAgentLaunch({
      adapter,
      executable: () => this.resolveExecutable(),
      timeout,
    });
  }

  get provenance() {
    return {
      isolation_profile: 'dedicated-chatgpt-v1',
      ...(this.adapter === 'sdk' && { sdk_version: AUDITED_CODEX_VERSION }),
    };
  }

  async preflight(signal?: AbortSignal): Promise<void> {
    await this.launch.preflight(signal);
    this.version = AUDITED_CODEX_VERSION_OUTPUT;
  }

  call(prompt: string, request: AgentRequest): Promise<string> {
    return this.launch.call(prompt, request);
  }

  // Explicit localhost audits use the same native policy builder.
  command(model: string, response: string, effort?: string): string[] {
    return [
      ...(this.executable ? [this.executable] : packagedLauncher()),
      ...codexArguments(model, effort, response),
    ];
  }

  private resolveExecutable(): string {
    if (this.executable === undefined) {
      try {
        return packagedCodexExecutable();
      } catch (error) {
        if (error instanceof CodexError) throw new AuthError('unsupported-runtime');
        throw error;
      }
    }

    const absolute = this.executable.includes('/')
      ? resolve(this.executable)
      : Bun.which(this.executable);
    if (!absolute) throw new EvalError('unsupported-runtime');
    return absolute;
  }
}
