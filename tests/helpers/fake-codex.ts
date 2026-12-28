#!/usr/bin/env -S bun --no-env-file --no-install
import { spawn } from 'node:child_process';
import {
  appendFileSync,
  fstatSync,
  readFileSync,
  readlinkSync,
  renameSync,
  writeFileSync,
} from 'node:fs';
import { join } from 'node:path';

import type { Criterion } from '../../src/evaluation/index.ts';
const args = process.argv.slice(2);
const fixture = (() => {
  try {
    return JSON.parse(
      readFileSync(process.argv[1]! + '.fixture.json', 'utf8'),
    ) as NodeJS.ProcessEnv;
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === 'ENOENT') return {};
    throw error;
  }
})();
const features = [
  'shell_tool',
  'apps',
  'plugins',
  'hooks',
  'memories',
  'multi_agent',
  'browser_use',
  'computer_use',
  'image_generation',
  'view_image',
  'sleep_tool',
  'workspace_dependencies',
  'skill_search',
  'artifact',
  'code_mode',
  'goals',
  'default_mode_request_user_input',
  'skip_host_skill_discovery',
];
const flags = [
  '--strict-config',
  '--ignore-user-config',
  '--ignore-rules',
  '--ephemeral',
  '--output-schema',
  '--output-last-message',
  '--json',
];
if (args.join() === '--version') console.log(fixture.FAKE_VERSION ?? 'codex-cli 0.165.0');
else if (args.includes('--help'))
  console.log(flags.filter((flag) => flag !== fixture.FAKE_MISSING).join(' '));
else if (args.join() === 'features,list')
  console.log(
    features
      .filter((feature) => feature !== fixture.FAKE_MISSING)
      .map((feature) => `${feature} stable true`)
      .join('\n'),
  );
else {
  const prompt = readFileSync(0, 'utf8');
  const responsePath = args.includes('--output-last-message')
    ? args[args.indexOf('--output-last-message') + 1]
    : undefined;
  const authFile = join(process.env.CODEX_HOME!, 'auth.json');
  const child = fixture.FAKE_CHILD ? spawn('/bin/sleep', ['60'], { stdio: 'inherit' }) : undefined;
  child?.unref();
  if (fixture.FAKE_LOG)
    appendFileSync(
      fixture.FAKE_LOG,
      JSON.stringify({
        args,
        prompt,
        cwd: process.cwd(),
        auth: readlinkSync(authFile),
        lock: fstatSync(3).ino,
        pid: process.pid,
        child: child?.pid,
        env: process.env,
      }) + '\n',
    );
  if (fixture.FAKE_DELAY_MS)
    await new Promise((resolve) => setTimeout(resolve, Number(fixture.FAKE_DELAY_MS)));
  if (fixture.FAKE_MODE === 'invalid-utf8') {
    process.stdout.write(Buffer.of(0xff));
    process.exit(0);
  }
  if (fixture.FAKE_MODE === 'oversize') {
    await Bun.write(Bun.stdout, Buffer.alloc(1024 * 1024 + 1, 0x61));
    await Bun.write(Bun.stderr, Buffer.alloc(1024 * 1024, 0x62));
    process.exit(1);
  }
  if (fixture.FAKE_MODE === 'refresh-failed' && args.includes('--output-schema')) {
    console.error(
      'Your access token could not be refreshed because your refresh token has expired. Please log out and sign in again.',
    );
    console.error('synthetic-sensitive-diagnostic');
    process.exit(1);
  }
  if (fixture.FAKE_MODE === 'rotate' || fixture.FAKE_MODE === 'replace-login') {
    const credentials = JSON.parse(readFileSync(authFile, 'utf8')) as {
      tokens: { refresh_token: string };
    };
    credentials.tokens.refresh_token = 'synthetic-renewed-refresh';
    if (fixture.FAKE_MODE === 'replace-login') {
      const target = readlinkSync(authFile);
      const replacement = target + '.replacement';
      writeFileSync(replacement, JSON.stringify(credentials), { mode: 0o600 });
      renameSync(replacement, target);
    } else {
      writeFileSync(authFile, JSON.stringify(credentials));
    }
  }
  let response = 'Routine. Keep this bounded.';
  if (args.includes('--output-schema')) {
    const payload = JSON.parse(prompt.split('EVALUATION DATA:\n')[1]!) as { criteria: Criterion[] };
    response =
      fixture.FAKE_MODE === 'invalid'
        ? 'invalid JSON'
        : JSON.stringify({
            assertions: payload.criteria.map((criterion) => ({
              id: criterion.id,
              passed: fixture.FAKE_MODE !== 'fail',
              reason: 'Observed',
              evidence_ids: ['line-1'],
            })),
          });
  }
  if (responsePath && fixture.FAKE_MODE !== 'missing-response')
    writeFileSync(responsePath, response);
  if (fixture.FAKE_MODE === 'invalid-event') console.log('invalid');
  else {
    console.log(JSON.stringify({ type: 'thread.started', thread_id: 'synthetic' }));
    console.log(JSON.stringify({ type: 'turn.started' }));
    console.log(
      JSON.stringify({
        type: 'item.completed',
        item: {
          type: fixture.FAKE_MODE === 'tool' ? 'command_execution' : 'agent_message',
          text: response,
        },
      }),
    );
    if (fixture.FAKE_MODE !== 'incomplete')
      console.log(
        JSON.stringify({ type: 'turn.completed', usage: { input_tokens: 0, output_tokens: 0 } }),
      );
  }
}
