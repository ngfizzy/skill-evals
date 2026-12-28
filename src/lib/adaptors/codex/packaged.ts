import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, join } from 'node:path';

import { CodexError } from './errors.ts';
import { AUDITED_CODEX_VERSION } from './version.ts';

const CODEX_TARGETS: Record<string, string> = {
  'darwin-arm64': 'aarch64-apple-darwin',
  'linux-arm64': 'aarch64-unknown-linux-musl',
  'linux-x64': 'x86_64-unknown-linux-musl',
};

// Resolve the native executable, rather than the JS launcher that drops extra fds.
export function packagedCodexExecutable(): string {
  const { platform: os, arch } = process;
  const key = `${os}-${arch}`;
  if (!Object.hasOwn(CODEX_TARGETS, key)) throw new CodexError('unsupported-runtime');
  const codexTarget = CODEX_TARGETS[key]!;

  try {
    const require = createRequire(import.meta.url);
    const cli = require.resolve('@openai/codex/package.json');
    const native = createRequire(cli).resolve(`@openai/codex-${os}-${arch}/package.json`);

    if (packageVersion(native) !== `${AUDITED_CODEX_VERSION}-${os}-${arch}`)
      throw new CodexError('unsupported-runtime');

    return join(dirname(native), 'vendor', codexTarget, 'bin', 'codex');
  } catch {
    throw new CodexError('unsupported-runtime');
  }
}

function packageVersion(path: string): unknown {
  const metadata: unknown = JSON.parse(readFileSync(path, 'utf8'));

  return metadata && typeof metadata === 'object' && 'version' in metadata
    ? metadata.version
    : undefined;
}

export function packagedLauncher(): string[] {
  try {
    const entrypoint = createRequire(import.meta.url).resolve('@openai/codex/bin/codex.js');
    // Run the official launcher with the same Bun runtime, without resolving a global codex.
    return [process.execPath, '--no-env-file', '--no-install', entrypoint];
  } catch (cause) {
    throw new Error(
      'Project Codex dependency is missing. Install dependencies or pass --codex PATH.',
      { cause },
    );
  }
}
