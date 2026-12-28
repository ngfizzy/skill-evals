import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdtemp, readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import test from 'node:test';

import { authLauncherProcess } from '../src/auth/runtime/launcher-command.ts';
import { gitProcess } from '../src/catalog/sources/remote-git/process.ts';
import { evaluationProcess } from '../src/evaluation/runtime/process-commands.ts';
import { ProcessTeardownError, type ProcessOptions } from '../src/lib/runtime/process/index.ts';

import { temporary } from './helpers/fixture.ts';

async function runProbe(root: string, program: string, options: Partial<ProcessOptions> = {}) {
  const executable = join(await mkdtemp(join(root, 'probe-')), 'codex');
  await writeFile(executable, `#!${process.execPath} --no-env-file\n${program}`, { mode: 0o700 });

  return evaluationProcess.run(
    { kind: 'codex-probe', executable, args: ['--version'] },
    {
      input: '',
      directory: root,
      timeoutMs: 6000,
      ...options,
    },
  );
}

test('auth launcher commands reject undeclared shapes before spawning', async (t) => {
  const directory = await temporary(t);
  const options = { input: '', directory, timeoutMs: 6000 };

  const invalidCommands: unknown[] = [
    { kind: 'evaluation-launcher' },
    { kind: 'auth-launcher', executable: '/missing/agent' },
  ];
  for (const command of invalidCommands) {
    await assert.rejects(
      authLauncherProcess.run(command as Parameters<typeof authLauncherProcess.run>[0], options),
      { message: 'Invalid process command' },
    );
  }
});

test('evaluation process commands reject undeclared shapes before spawning', async (t) => {
  const directory = await temporary(t);
  const options = { input: '', directory, timeoutMs: 6000 };
  const executable = '/missing/agent';

  await assert.rejects(
    // @ts-expect-error Arbitrary argv is outside the process command type.
    evaluationProcess.run([process.execPath, '-e', ''], options),
    { message: 'Invalid process command' },
  );

  const untypedCommands: unknown[] = [
    { kind: 'unknown' },
    { kind: 'auth-launcher' },
    { kind: 'evaluation-launcher', executable },
    { kind: 'sdk-worker', bridgeExecutable: 'relative/path' },
    { kind: 'codex-probe', executable, args: ['--version', '--help'] },
    { kind: 'git', executable, args: ['init', '--bare', '--template='] },
  ];
  for (const command of untypedCommands) {
    await assert.rejects(
      evaluationProcess.run(command as Parameters<typeof evaluationProcess.run>[0], options),
      { message: 'Invalid process command' },
    );
  }
});

test('catalog Git commands reject undeclared shapes before spawning', async (t) => {
  const directory = await temporary(t);
  const options = { input: '', directory, timeoutMs: 6000 };
  const executable = '/missing/git';
  const initArgs = ['init', '--bare', '--template='];

  const invalidCommands: unknown[] = [
    { kind: 'git', executable, args: ['status'] },
    { kind: 'git', executable, args: ['cat-file', '-s', '--batch'] },
    { kind: 'git', executable: 'relative/git', args: initArgs },
    { kind: 'git', executable, args: initArgs, env: {} },
  ];
  for (const command of invalidCommands) {
    await assert.rejects(gitProcess.run(command as Parameters<typeof gitProcess.run>[0], options), {
      message: 'Invalid process command',
    });
  }
});

test('process stdin/stdout, spawn error, nonzero exit and bounded stderr diagnostics', async (t) => {
  const root = await temporary(t);
  assert.equal(
    await runProbe(root, 'process.stdin.pipe(process.stdout)', { input: 'hello' }),
    'hello',
  );
  await assert.rejects(
    runProbe(root, 'process.stderr.write("deliberate diagnostic");process.exit(7)'),
    /exited 7: deliberate diagnostic/,
  );
  await assert.rejects(
    evaluationProcess.run(
      { kind: 'codex-probe', executable: '/missing/agent', args: ['--version'] },
      { input: '', directory: root, timeoutMs: 6000 },
    ),
    /process error/,
  );
});

test('bounds include timeout, combined streams and output emitted immediately before exit', async (t) => {
  const root = await temporary(t);
  await assert.rejects(runProbe(root, 'setTimeout(()=>{},10000)', { timeoutMs: 80 }), /timed out/);
  for (const program of [
    'process.stdout.write("x".repeat(3000000))',
    'process.stderr.write("x".repeat(3000000))',
    'process.stdout.write("x".repeat(1500000));process.stderr.write("x".repeat(1500000))',
  ])
    await assert.rejects(runProbe(root, program), /output exceeded/);
});

test('stdout callbacks stream output and callback failure terminates the process', async (t) => {
  const root = await temporary(t);
  const chunks: Buffer[] = [];
  const result = await runProbe(root, 'process.stdout.write("streamed")', {
    onStdout: (chunk) => chunks.push(chunk),
  });
  assert.equal(Buffer.concat(chunks).toString(), result);

  await assert.rejects(
    runProbe(root, 'console.log("ready");setInterval(()=>{},1000)', {
      onStdout() {
        throw new Error('consumer failure');
      },
    }),
    /Process output consumer failed/,
  );
});

test('one manager keeps concurrent output and cancellation independent', async (t) => {
  const root = await temporary(t);
  const controller = new AbortController();
  const interrupted = assert.rejects(
    runProbe(root, 'console.log("cancel-me");setInterval(()=>{},1000)', {
      signal: controller.signal,
      onStdout: () => controller.abort(),
    }),
    /interrupted/,
  );
  const successful = runProbe(root, 'setTimeout(()=>process.stdout.write("survived"),100)');

  const [, output] = await Promise.all([interrupted, successful]);
  assert.equal(output, 'survived');
});

test('collects separate teardown confirmations for concurrently exiting supervisors', async (t) => {
  const root = await temporary(t);
  const expected = Array.from({ length: 8 }, (_, index) => `probe-${index}`);

  const outputs = await Promise.all(
    expected.map((value) => runProbe(root, `process.stdout.write(${JSON.stringify(value)})`)),
  );

  assert.deepEqual(outputs, expected);
});

test(
  'cooperative cancellation bounds a process that ignores SIGTERM',
  { timeout: 15_000 },
  async (t) => {
    const root = await temporary(t);
    const controller = new AbortController();
    let output = '';
    const program = `
    process.on('SIGTERM', () => process.stdout.write('ignored\\n'));
    process.stdout.write('ready\\n');
    setInterval(() => {}, 1000);
  `;

    await assert.rejects(
      runProbe(root, program, {
        termination: 'cooperative',
        timeoutMs: 12_000,
        signal: controller.signal,
        onStdout(chunk) {
          output += chunk.toString();
          if (output.includes('ready\n')) controller.abort();
        },
      }),
      /Evaluation interrupted/,
    );
    assert.equal(output, 'ready\nignored\n');
  },
);

test('rejects when a detached child leaves output open after the supervisor exits', async (t) => {
  const root = await temporary(t);
  const program = `
    const { spawn } = require('node:child_process');
    const child = spawn(process.execPath, ['-e', 'setTimeout(() => {}, 12000)'], {
      detached: true,
      stdio: 'inherit',
    });
    child.once('spawn', () => {
      console.log(child.pid);
      process.exit(0);
    });
  `;
  let pid = 0;
  t.after(() => {
    if (Number.isSafeInteger(pid) && pid > 1) process.kill(pid, 'SIGKILL');
  });

  await assert.rejects(
    runProbe(root, program, {
      onStdout: (chunk) => {
        pid = Number(chunk.toString().trim());
      },
    }),
    (error) =>
      error instanceof ProcessTeardownError &&
      /output remained open after exit/i.test(error.message),
  );

  assert.ok(Number.isSafeInteger(pid) && pid > 1);
});

for (const mode of ['timeout', 'leader-exit', 'abort'])
  test(`kills descendants on ${mode}`, async (t) => {
    const root = await temporary(t),
      pidPath = join(root, 'child.pid');
    const program = `const {spawn}=require('node:child_process'); const fs=require('node:fs');
    const child=spawn(process.execPath,['-e','setTimeout(()=>{},20000)'],{stdio:'inherit'});
    fs.writeFileSync(${JSON.stringify(pidPath)},String(child.pid)); console.log('child ready');
    ${mode === 'leader-exit' ? 'process.exit(0)' : 'setTimeout(()=>{},20000)'};`;
    const controller = new AbortController();
    const promise = runProbe(root, program, {
      timeoutMs: mode === 'timeout' ? 2000 : 6000,
      signal: controller.signal,
      onStdout: () => {
        if (mode === 'abort') controller.abort();
      },
    });
    if (mode === 'leader-exit') await promise;
    else await assert.rejects(promise, mode === 'timeout' ? /timed out/ : /interrupted/);
    const pid = Number(await readFile(pidPath, 'utf8'));
    if (process.platform === 'linux') {
      assert.throws(() => process.kill(pid, 0), { code: 'ESRCH' });
      return;
    }
    try {
      process.kill(pid, 0);
      const state = execFileSync('ps', ['-o', 'stat=', '-p', String(pid)], {
        encoding: 'utf8',
      }).trim();
      assert.ok(!state || state.startsWith('Z'), `Descendant ${pid} still running: ${state}`);
    } catch (error) {
      if (!(
        error &&
        typeof error === 'object' &&
        (('code' in error && error.code === 'ESRCH') || ('status' in error && error.status === 1))
      ))
        throw error;
    }
  });
