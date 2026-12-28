import { randomUUID } from 'node:crypto';
import { constants, type Stats } from 'node:fs';
import {
  lstat,
  mkdir,
  open,
  realpath,
  rename,
  statfs,
  unlink,
  type FileHandle,
} from 'node:fs/promises';
import { homedir } from 'node:os';
import { isAbsolute, join, resolve } from 'node:path';

import { z } from 'zod';

import {
  ensureDirectory,
  isSameFile,
  readUpTo,
  type FileIdentity,
} from '../../lib/common/index.ts';
import { AuthError } from '../contracts/errors.ts';
import type { AuthState, AuthStoreLocation } from '../contracts/types.ts';

export const MAX_CREDENTIAL_BYTES = 65_536;

const AUTH_FILE_NAME = 'auth.json';
const PRIVATE_DIRECTORY_MODE = 0o700;
const PRIVATE_FILE_MODE = 0o600;

// statfs magic numbers for local filesystems. Network and FUSE mounts are rejected.
const DARWIN_LOCAL_FILESYSTEMS = [
  0x1a, // APFS
  0x11, // HFS+
];
const LINUX_LOCAL_FILESYSTEMS = [
  0xef53, // ext2/3/4
  0x1021994, // tmpfs
  0x794c7630, // overlayfs
  0x58465342, // XFS
  0x9123683e, // Btrfs
];

const chatgptCredentialsSchema = z.object({
  auth_mode: z.literal('chatgpt'),
  OPENAI_API_KEY: z.union([z.null(), z.literal('')]).optional(),
  tokens: z.object({
    account_id: z.string().nullish(),
    id_token: z.string().min(1),
    access_token: z.string().min(1),
    refresh_token: z.string().min(1),
  }),
});

interface EvaluationIdentity extends FileIdentity {
  account: string | undefined;
  subject: string | undefined;
}

export class AuthStore {
  constructor(readonly location: AuthStoreLocation) {}

  static async resolve(env: NodeJS.ProcessEnv = process.env): Promise<AuthStore> {
    const home = env.HOME || homedir();
    const data = env.XDG_DATA_HOME || join(home, '.local', 'share');
    if (!isAbsolute(data) || !isAbsolute(home)) throw new AuthError('invalid-store');

    try {
      await mkdir(data, { recursive: true, mode: PRIVATE_DIRECTORY_MODE });
      const application = join(await realpath(data), 'skill-evals');
      await ensureDirectory(application, PRIVATE_DIRECTORY_MODE);
      AuthStore.assertPrivateDirectory(await lstat(application));

      const directory = join(application, 'codex-auth');
      await ensureDirectory(directory, PRIVATE_DIRECTORY_MODE);

      const store = new AuthStore({
        directory,
        authFile: join(directory, AUTH_FILE_NAME),
        normalDirectory: resolve(env.CODEX_HOME || join(home, '.codex')),
      });

      await store.assertValid();
      return store;
    } catch {
      throw new AuthError('invalid-store');
    }
  }

  // Call only while the store lease is held. Token values never leave this boundary.
  async inspectCredentials(): Promise<AuthState> {
    return (await this.readCredentials()) === undefined ? 'signed-out' : 'signed-in';
  }

  async evaluationIdentity(): Promise<EvaluationIdentity | undefined> {
    const before = await lstat(this.location.authFile).catch((error: NodeJS.ErrnoException) => {
      if (error.code === 'ENOENT') return undefined;
      throw new AuthError('invalid-store');
    });

    const text = await this.readCredentials();
    if (!before && text === undefined) return undefined;
    const after = await lstat(this.location.authFile).catch(() => {
      throw new AuthError('invalid-store');
    });

    if (!before || text === undefined || !isSameFile(before, after))
      throw new AuthError('invalid-store');

    const { tokens } = chatgptCredentialsSchema.parse(JSON.parse(text));

    return {
      dev: before.dev,
      ino: before.ino,
      account: tokens.account_id ?? undefined,
      subject: tokenSubject(tokens.id_token),
    };
  }

  async verifyEvaluationIdentity(before: EvaluationIdentity): Promise<void> {
    const after = await this.evaluationIdentity();

    if (
      !after ||
      !isSameFile(before, after) ||
      before.account !== after.account ||
      before.subject !== after.subject
    )
      throw new AuthError('invalid-store');
  }

  // Run after the login processes have stopped. The replacement is staged in the
  // store directory so publication is atomic even when the workspace is on another mount.
  async publishLogin(staged: AuthStore): Promise<void> {
    const credentials = await staged.readCredentials();
    if (credentials === undefined) throw new AuthError('login-required');

    await this.assertValid();

    const temporary = join(this.location.directory, `.${AUTH_FILE_NAME}.${randomUUID()}`);
    const file = await open(temporary, 'wx', PRIVATE_FILE_MODE);
    try {
      try {
        await file.writeFile(credentials);
      } finally {
        await file.close();
      }

      await rename(temporary, this.location.authFile);
    } finally {
      await unlink(temporary).catch((error: NodeJS.ErrnoException) => {
        if (error.code !== 'ENOENT') throw error;
      });
    }
  }

  async assertValid(): Promise<void> {
    try {
      const canonical = await realpath(this.location.directory);
      const normal = await realpath(this.location.normalDirectory).catch(
        (error: NodeJS.ErrnoException) => {
          if (error.code !== 'ENOENT') throw error;
          return resolve(this.location.normalDirectory);
        },
      );
      if (
        canonical !== this.location.directory ||
        canonical === normal ||
        this.location.authFile !== join(canonical, AUTH_FILE_NAME)
      )
        throw new AuthError('invalid-store');
      AuthStore.assertPrivateDirectory(await lstat(canonical));

      const { type } = await statfs(canonical);
      const local =
        process.platform === 'darwin' ? DARWIN_LOCAL_FILESYSTEMS : LINUX_LOCAL_FILESYSTEMS;
      if (!local.includes(type >>> 0)) throw new AuthError('invalid-store');
    } catch {
      throw new AuthError('invalid-store');
    }
  }

  static assertPrivateDirectory(stat: Stats): void {
    if (!AuthStore.isOwnedWithMode(stat, PRIVATE_DIRECTORY_MODE) || !stat.isDirectory())
      throw new AuthError('invalid-store');
  }

  // A second hard link would let another path observe or replace the credentials.
  static assertPrivateFile(stat: Stats): void {
    if (!AuthStore.isOwnedWithMode(stat, PRIVATE_FILE_MODE) || !stat.isFile() || stat.nlink !== 1)
      throw new AuthError('invalid-store');
  }

  private async readCredentials(): Promise<string | undefined> {
    await this.assertValid();

    let file: FileHandle;
    try {
      file = await open(
        this.location.authFile,
        constants.O_RDONLY | constants.O_NOFOLLOW | constants.O_NONBLOCK,
      );
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code === 'ENOENT') return undefined;
      throw new AuthError('invalid-store');
    }

    try {
      const text = await this.readCredentialFile(file);

      if (!chatgptCredentialsSchema.safeParse(JSON.parse(text)).success)
        throw new AuthError('invalid-credentials');

      return text;
    } catch (error) {
      if (error instanceof AuthError) throw error;
      throw new AuthError('invalid-credentials');
    } finally {
      await file.close();
    }
  }

  private static isOwnedWithMode(stat: Stats, mode: number): boolean {
    return (
      Boolean(process.getuid) && stat.uid === process.getuid!() && (stat.mode & 0o7777) === mode
    );
  }

  private async readCredentialFile(file: FileHandle): Promise<string> {
    const stat = await file.stat();
    AuthStore.assertPrivateFile(stat);
    if (stat.size > MAX_CREDENTIAL_BYTES) throw new AuthError('invalid-credentials');

    // Read one byte past the limit to catch a file that grew after stat.
    const contents = await readUpTo(file, MAX_CREDENTIAL_BYTES + 1);
    if (contents.length > MAX_CREDENTIAL_BYTES) throw new AuthError('invalid-credentials');

    if (!isSameFile(stat, await lstat(this.location.authFile)))
      throw new AuthError('invalid-store');

    return new TextDecoder('utf-8', { fatal: true }).decode(contents);
  }
}

function tokenSubject(token: string): string | undefined {
  const payload = token.split('.')[1];
  if (!payload) return undefined;

  try {
    const claims: unknown = JSON.parse(Buffer.from(payload, 'base64url').toString('utf8'));
    if (claims && typeof claims === 'object' && 'sub' in claims && typeof claims.sub === 'string')
      return claims.sub;
    return undefined;
  } catch {
    return undefined;
  }
}
