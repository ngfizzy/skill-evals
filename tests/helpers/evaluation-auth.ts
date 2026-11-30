import { writeFileSync } from 'node:fs';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';

export function syntheticAuthEnvironment(root: string): NodeJS.ProcessEnv {
  return { HOME: root, XDG_DATA_HOME: root, CODEX_HOME: join(root, 'normal-codex') };
}

export async function seedEvaluationLogin(root: string): Promise<string> {
  const app = join(root, 'skill-evals');
  const store = join(app, 'codex-auth');
  const credentials = join(store, 'auth.json');

  await mkdir(app, { mode: 0o700, recursive: true });
  await mkdir(store, { mode: 0o700, recursive: true });
  await writeFile(
    credentials,
    JSON.stringify({
      auth_mode: 'chatgpt',
      last_refresh: new Date().toISOString(),
      tokens: {
        account_id: 'synthetic-account',
        id_token: syntheticJwt({
          sub: 'synthetic-user',
          email: 'synthetic@example.invalid',
          'https://api.openai.com/auth': { chatgpt_account_id: 'synthetic-account' },
        }),
        access_token: 'synthetic-access',
        refresh_token: 'synthetic-refresh',
      },
    }),
    { mode: 0o600 },
  );

  return credentials;
}

export async function installFakeCodex(executable: string): Promise<string> {
  const script = await readFile(new URL('./fake-codex.ts', import.meta.url), 'utf8');
  const body = script.slice(script.indexOf('\n') + 1);
  await writeFile(executable, `#!${process.execPath} --no-env-file\n${body}`, { mode: 0o700 });
  return executable;
}

export function configureFakeCodex(executable: string, settings: NodeJS.ProcessEnv): void {
  writeFileSync(executable + '.fixture.json', JSON.stringify(settings), { mode: 0o600 });
}

function syntheticJwt(claims: object): string {
  const encode = (data: object) => Buffer.from(JSON.stringify(data)).toString('base64url');
  return [encode({ alg: 'RS256' }), encode(claims), 'synthetic'].join('.');
}
