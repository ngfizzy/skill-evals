import { AuthError } from '../contracts/errors.ts';

// Authentication runs only on the Bun runtime that was audited for credential isolation.
export const AUDITED_BUN_VERSION = '1.4.4';

export interface SupportedPlatform {
  os: 'darwin' | 'linux';
  arch: 'arm64' | 'x64';
}

export function supportedPlatform(): SupportedPlatform {
  if (!isAuditedAuthPlatform()) throw new AuthError('unsupported-runtime');

  return {
    os: process.platform as SupportedPlatform['os'],
    arch: process.arch as SupportedPlatform['arch'],
  };
}

export function isAuditedAuthPlatform(): boolean {
  return (
    (process.platform === 'darwin' && process.arch === 'arm64') ||
    (process.platform === 'linux' && (process.arch === 'arm64' || process.arch === 'x64'))
  );
}
