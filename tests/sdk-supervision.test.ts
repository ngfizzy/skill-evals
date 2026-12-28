import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import type { Writable } from 'node:stream';
import { mkdir, readdir, readFile, rm, stat } from 'node:fs/promises';
import { dirname, extname, join, resolve } from 'node:path';
import test from 'node:test';
import { setTimeout as delay } from 'node:timers/promises';

import { AuthCleanup } from '../src/auth/credentials/cleanup.ts';
import { CredentialLock } from '../src/auth/credentials/lock.ts';
import { AuthStore } from '../src/auth/credentials/store.ts';
import { CLEANUP_NOTICE, CleanupNotice } from '../src/evaluation/runtime/protocol.ts';
import type { Report } from '../src/evaluation/report/index.ts';

import {
  configureFakeCodex,
  installFakeCodex,
  seedEvaluationLogin,
  syntheticAuthEnvironment,
} from './helpers/evaluation-auth.ts';
import { jsonCase, skill, temporary } from './helpers/fixture.ts';

const cli = resolve(process.env.SKILL_EVALS_TEST_ENTRY ?? 'src/entrypoints/main.ts');
function processScript(name: string): string {
  return join(dirname(cli), name + extname(cli));
}

const slowStartup = process.platform === 'linux' && process.arch === 'x64';
const readinessMs = slowStartup ? 20_000 : 4_000;
const testTimeout = slowStartup ? 50_000 : 20_000;

test('cleanup notice transfers ownership only after matching the complete wire message', () => {
  const notice = new CleanupNotice();
  assert.equal(notice.receive(Buffer.from(CLEANUP_NOTICE.slice(0, -1))), undefined);
  assert.equal(notice.failureReported, false);
  assert.equal(notice.receive(Buffer.from('\n'))?.code, 'cleanup-required');
  assert.equal(notice.failureReported, true);

  const result = new CleanupNotice();
  assert.equal(result.receive(Buffer.from(CLEANUP_NOTICE.trim())), undefined);
  assert.equal(result.receive(Buffer.from(' ')), undefined);
  assert.equal(result.failureReported, false);
});

test('native gate exits without execution if registration acknowledgment is absent or invalid', async () => {
  const gate = processScript('native-gate');
  for (const acknowledgment of [Buffer.alloc(0), Buffer.of(0)]) {
    const child = spawn(process.execPath, ['--no-env-file', gate, '/bin/echo', 'launched'], {
      stdio: ['ignore', 'pipe', 'pipe', 'ignore', 'pipe'],
    });
    const exit = new Promise<number | null>((resolve, reject) => {
      child.once('error', reject);
      child.once('close', resolve);
    });
    const output: Buffer[] = [];
    child.stdout!.on('data', (bytes: Buffer) => output.push(bytes));
    const authorization = child.stdio[4] as Writable;
    authorization.end(acknowledgment);

    assert.equal(await exit, 2);
    assert.equal(Buffer.concat(output).toString(), '');
  }
});

test('gate death before an acknowledgment does not execute native Codex', async () => {
  const gate = processScript('native-gate');
  const child = spawn(process.execPath, ['--no-env-file', gate, '/bin/echo', 'launched'], {
    stdio: ['ignore', 'pipe', 'pipe', 'ignore', 'pipe'],
  });
  const output: Buffer[] = [];
  child.stdout!.on('data', (bytes: Buffer) => output.push(bytes));
  const closed = once(child, 'close');
  await once(child, 'spawn');
  child.kill('SIGKILL');
  assert.equal((await closed)[1], 'SIGKILL');
  assert.equal(Buffer.concat(output).toString(), '');
});

for (const phase of ['launcher', 'starting']) {
  test(
    `parent recovers a launcher that dies before registration (${phase})`,
    { timeout: testTimeout },
    async (t) => {
      const root = await temporary(t);
      const workspace = join(root, 'workspace');
      await mkdir(workspace, { mode: 0o700 });
      await seedEvaluationLogin(root);
      const env = { ...process.env, ...syntheticAuthEnvironment(root) };
      const { location: store } = await AuthStore.resolve(env);
      const script = resolve('tests/helpers/evaluation-startup.ts');
      const child = spawn(process.execPath, ['--no-env-file', script, workspace, phase], { env });
      t.after(() => {
        if (child.exitCode === null && child.signalCode === null) child.kill('SIGKILL');
      });
      const done = once(child, 'close');
      const [ready] = (await Promise.race([
        once(child.stdout, 'data'),
        done.then(() => assert.fail('fixture exited before recording its workspace')),
      ])) as unknown[];
      assert.match(String(ready), /waiting for registration/);
      assert.equal(await AuthCleanup.pending(store), true);

      child.kill('SIGKILL');
      assert.equal((await done)[1], 'SIGKILL');
      await CredentialLock.finishWorkspace(store, workspace);

      assert.equal(await AuthCleanup.pending(store), false);
      await assert.rejects(stat(workspace), { code: 'ENOENT' });
      const next = await CredentialLock.acquire(store, undefined, 1000);
      await next.release();
    },
  );
}

interface NativeCall {
  cwd: string;
  pid: number;
  child: number;
}

// Check access before launching a process tree that the test must supervise.
let inspectionReady: Promise<void> | undefined;

async function verifyProcessInspection(): Promise<void> {
  const rows = await processTable();
  assert.ok(
    rows.some(({ pid }) => pid === process.pid),
    'SDK tests require process inspection',
  );
}

for (const interruption of [
  'cancel',
  'parent',
  'launcher',
  'worker',
  'bridge',
  'timeout',
  'native-exit',
] as const) {
  test(
    `SDK ${interruption}: stop native descendants and verify credential custody`,
    { timeout: testTimeout },
    async (t) => {
      await (inspectionReady ??= verifyProcessInspection());

      const root = await temporary(t);
      const doc = jsonCase();
      doc.evals.push({ ...doc.evals[0], id: 'pending' });
      await skill(root, 'routing', doc);

      const executable = await installFakeCodex(join(root, 'fake-codex'));
      const credentials = await seedEvaluationLogin(root);
      const output = join(root, 'report.json');
      const log = join(root, 'calls.jsonl');
      const env = { ...process.env, ...syntheticAuthEnvironment(root) };
      configureFakeCodex(executable, {
        FAKE_LOG: log,
        FAKE_CHILD: 'yes',
        FAKE_DELAY_MS: interruption === 'native-exit' ? '0' : '60000',
      });

      const child = Bun.spawn(
        [
          process.execPath,
          '--no-env-file',
          cli,
          '--root',
          root,
          '--codex',
          executable,
          '--adapter',
          'sdk',
          '--timeout',
          interruption === 'timeout' ? (slowStartup ? '4' : '1') : slowStartup ? '25' : '8',
          '--limit',
          '1',
          '--model',
          'synthetic',
          '--output',
          output,
        ],
        { env, stdout: 'pipe', stderr: 'pipe' },
      );
      t.after(() => {
        if (child.exitCode === null) child.kill();
      });

      const [out, err] = [new Response(child.stdout).text(), new Response(child.stderr).text()];
      const call = await until(async (): Promise<NativeCall | undefined> => {
        try {
          const data = await readFile(log, 'utf8');
          return JSON.parse(data.split('\n')[0]!) as NativeCall;
        } catch {
          return undefined;
        }
      });
      const workspace = dirname(dirname(call.cwd));
      const start = await processTable();
      if (interruption !== 'native-exit' && interruption !== 'timeout') {
        assert.ok(start.some(({ pid }) => pid === call.pid));
        assert.ok(start.some(({ pid }) => pid === call.child));
      }

      if (interruption === 'cancel' || interruption === 'parent')
        child.kill(interruption === 'cancel' ? 'SIGINT' : 'SIGKILL');
      else if (interruption === 'launcher') {
        const native = start.find(({ pid }) => pid === call.pid)!;
        const gate = start.find(({ pid }) => pid === native.parent);
        assert.ok(gate && gate.command.includes(processScript('native-gate')));
        const launcher = start.find(({ pid }) => pid === gate.parent);
        assert.ok(launcher && launcher.command.includes(processScript('evaluation-launcher')));
        process.kill(launcher.pid, 'SIGKILL');
      } else if (interruption === 'worker' || interruption === 'bridge') {
        const worker = start.find(
          ({ command }) =>
            command.includes(`${processScript('sdk-worker')} ${workspace}/bridge`) &&
            !command.includes(processScript('supervisor')),
        );
        assert.ok(worker, 'missing SDK worker');
        const bridge = start.find(
          ({ parent, command }) =>
            parent === worker.pid && command.includes(processScript('sdk-bridge')),
        );
        assert.ok(bridge, 'missing SDK bridge');

        const supervisor = start.find(({ pid }) => pid === worker.parent);
        assert.ok(supervisor && supervisor.command.includes(processScript('supervisor')));
        assert.equal(worker.group, supervisor.pid);
        assert.equal(bridge.group, worker.group);

        const native = start.find(({ pid }) => pid === call.pid);
        const gate = start.find(({ pid }) => pid === native?.parent);
        const launcher = start.find(({ pid }) => pid === gate?.parent);
        assert.ok(launcher && launcher.command.includes(processScript('evaluation-launcher')));
        assert.equal(gate?.group, launcher.pid);
        assert.equal(native?.group, launcher.pid);
        assert.notEqual(native?.group, worker.group);

        process.kill(interruption === 'worker' ? worker.pid : bridge.pid, 'SIGKILL');
      }

      const code = await child.exited;
      const diagnostics = (await out) + (await err);
      if (interruption === 'native-exit') assert.equal(code, 0, diagnostics);
      else if (interruption !== 'parent') assert.equal(code, 2, diagnostics);

      const calls = (await readFile(log, 'utf8'))
        .trim()
        .split('\n')
        .map((line) => JSON.parse(line) as NativeCall);
      const nativePids = new Set(calls.flatMap(({ pid, child }) => [pid, child]));
      await until(async () => {
        const table = await processTable();
        return (
          !table.some(({ pid, status }) => nativePids.has(pid) && !status.startsWith('Z')) ||
          undefined
        );
      });
      if (interruption === 'launcher') {
        const record = JSON.parse(
          await readFile(join(dirname(credentials), '.auth-context.json'), 'utf8'),
        ) as { workspace: string; phase: string };
        assert.equal(record.workspace, workspace);
        assert.equal(record.phase, 'guardian');
        assert.match(diagnostics, /cleanup could not be verified/);
        await rm(workspace, { recursive: true, force: true });
        return;
      }

      await until(async () => {
        try {
          await stat(workspace);
        } catch (error) {
          if ((error as NodeJS.ErrnoException).code === 'ENOENT') return true;
          throw error;
        }
      });
      assert.ok(await Bun.file(credentials).exists());
      const status = Bun.spawnSync([process.execPath, cli, 'auth', 'status'], { env });
      assert.equal(status.exitCode, 0);
      assert.equal(status.stdout.toString().trim(), 'signed-in');

      const report = JSON.parse(await readFile(output, 'utf8')) as Report;
      if (interruption === 'cancel') {
        assert.equal(report.interrupted, true);
        assert.equal(report.results[0]!.score, null);
      }
      if (interruption === 'timeout') {
        assert.equal(report.results[0]!.error, 'Agent timed out');
        assert.equal(report.results[0]!.score, null);
      }
      if (interruption === 'native-exit') {
        assert.equal(calls.length, 2);
        assert.equal(report.results[0]!.status, 'passed');
      }
      if (interruption === 'parent') {
        assert.equal(report.results.length, 0);
        assert.equal(report.finished_at, undefined);
      }
    },
  );
}

interface ProcessRow {
  pid: number;
  parent: number;
  group: number;
  status: string;
  command: string;
}

async function processTable(): Promise<ProcessRow[]> {
  if (process.platform === 'linux') return linuxProcessTable();

  const child = Bun.spawn(['/bin/ps', '-axo', 'pid=,ppid=,pgid=,stat=,command='], {
    stdout: 'pipe',
  });
  const output = await new Response(child.stdout).text();
  assert.equal(await child.exited, 0);

  return output
    .trim()
    .split('\n')
    .flatMap((line) => {
      const match = /^\s*(\d+)\s+(\d+)\s+(\d+)\s+(\S+)\s+(.*)$/.exec(line);
      return match
        ? [
            {
              pid: Number(match[1]),
              parent: Number(match[2]),
              group: Number(match[3]),
              status: match[4]!,
              command: match[5]!,
            },
          ]
        : [];
    });
}

async function until<T>(poll: () => Promise<T | undefined>): Promise<T> {
  const start = performance.now();
  while (performance.now() - start < readinessMs) {
    const value = await poll();
    if (value !== undefined) return value;
    await delay(20);
  }
  return assert.fail('Timed out waiting for the synthetic process state');
}

async function linuxProcessTable(): Promise<ProcessRow[]> {
  const rows = await Promise.all(
    (await readdir('/proc'))
      .filter((name) => /^\d+$/.test(name))
      .map(async (name) => {
        try {
          const [stat, command] = await Promise.all([
            readFile(`/proc/${name}/stat`, 'utf8'),
            readFile(`/proc/${name}/cmdline`, 'utf8'),
          ]);
          const [status, parent, group] = stat.slice(stat.lastIndexOf(') ') + 2).split(' ');
          if (status && parent && group)
            return {
              pid: Number(name),
              parent: Number(parent),
              group: Number(group),
              status,
              command: command.replaceAll('\0', ' '),
            };
        } catch (error) {
          // A process can exit before either opening or reading its procfs files.
          const code = (error as NodeJS.ErrnoException).code;
          if (code !== 'ENOENT' && code !== 'ESRCH') throw error;
        }
      }),
  );
  return rows.filter((row) => row !== undefined);
}
