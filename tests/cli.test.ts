import assert from 'node:assert/strict';
import { spawn, spawnSync } from 'node:child_process';
import { readFile, readdir, realpath, stat, symlink, writeFile } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import test, { type TestContext } from 'node:test';

import { validateEvents } from '../src/lib/adaptors/codex/events.ts';
import { CodexAgent } from '../src/evaluation/runtime/codex-agent.ts';
import type { Criterion } from '../src/evaluation/index.ts';
import { ReportWriter, withSummary, type Report } from '../src/evaluation/report/index.ts';
import { CliDispatcher } from '../src/cli/dispatch.ts';
import {
  CommandFactory,
  EvaluationCommand,
  HelpCommand,
  ListCommand,
  ViewCommand,
} from '../src/cli/commands/index.ts';

import {
  configureFakeCodex,
  installFakeCodex,
  seedEvaluationLogin,
  syntheticAuthEnvironment,
} from './helpers/evaluation-auth.ts';
import { temporary, skill, fakeAgent, jsonCase, reportFixture } from './helpers/fixture.ts';

const cli = resolve('src/main.ts');

async function setup(t: TestContext) {
  const root = await temporary(t);
  await skill(root);
  const executable = await installFakeCodex(join(root, 'fake-codex'));
  await seedEvaluationLogin(root);
  return { root, executable };
}

function invoke(root: string, args: string[] = [], env: NodeJS.ProcessEnv = {}) {
  const executable = args[args.indexOf('--codex') + 1];
  if (args.includes('--codex') && executable === join(root, 'fake-codex'))
    configureFakeCodex(executable, env);

  const roots = args.includes('--view') ? [] : ['--root', root];
  const result = spawnSync(process.execPath, [cli, ...roots, ...args], {
    encoding: 'utf8',
    timeout: 10000,
    env: { ...process.env, ...syntheticAuthEnvironment(root), ...env },
  });
  assert.ifError(result.error);
  return result;
}

test('runCli releases signal listeners after each invocation', async (t) => {
  t.mock.method(console, 'log', () => {});
  t.mock.method(console, 'error', () => {});

  const listenerCounts = () => [process.listenerCount('SIGINT'), process.listenerCount('SIGTERM')];
  const before = listenerCounts();
  const exitCode = process.exitCode;
  const { runCli } = await import('../src/cli/index.ts');
  assert.deepEqual(listenerCounts(), before);

  assert.equal(await runCli(['--help']), 0);
  assert.deepEqual(listenerCounts(), before);
  assert.equal(await runCli(['--not-a-known-option']), 2);
  assert.deepEqual(listenerCounts(), before);
  assert.equal(process.exitCode, exitCode);
});

test('offline listing works without Codex; filters, explicit model and bounds fail closed', async (t) => {
  const { root } = await setup(t);
  assert.equal(invoke(root, ['--list', '--limit', '2147483']).status, 0);
  const missingModel = invoke('/missing/root');
  assert.equal(missingModel.status, 2);
  assert.match(missingModel.stderr, /Live runs require --model MODEL/);
  const invalidValues = invoke(root, [
    '--model',
    'fixture',
    '--timeout',
    '+1',
    '--adapter',
    'unknown',
  ]);
  assert.equal(invalidValues.status, 2);
  assert.match(invalidValues.stderr, /timeout must be a positive integer of at most 2147483/);
  const invalidAdapter = invoke(root, ['--model', 'fixture', '--adapter', 'unknown']);
  assert.equal(invalidAdapter.status, 2);
  assert.match(invalidAdapter.stderr, /Expected one of cli, sdk; got unknown/);
  for (const args of [
    [],
    ['--list', '--skill', 'missing'],
    ['--list', '--limit', '0'],
    ['--list', '--limit', '-1'],
    ['--list', '--limit', '2147484'],
    ['--list', '--limit', '1e3'],
    ['--model', ' '],
    ['--unknown'],
    ['unexpected'],
  ]) {
    assert.equal(invoke(root, args).status, 2, args.join(' '));
  }
});

test('View rejects flags outside its own definitions before validating display values', () => {
  const args = ['--view', 'report.json', '--width', '0'];
  for (const [extraArgs, error] of [
    [['--root', ' '], /Unknown option '--root'/],
    [['--model', 'candidate'], /Unknown option '--model'/],
    [['--color', ' '], /Option must not be empty/],
    [[], /width must be a positive integer/],
  ] as const) {
    const result = invoke('/missing/root', [...args, ...extraArgs]);
    assert.equal(result.status, 2);
    assert.equal(result.stdout, '');
    assert.match(result.stderr, error);
  }
});

test('Help accepts its aliases and rejects flags from other commands', async () => {
  const output: string[] = [];
  const errors: string[] = [];
  const dispatcher = new CliDispatcher(
    { out: (text) => output.push(text), err: (text) => errors.push(text) },
    () => assert.fail('Help must never create an agent'),
  );

  for (const flag of ['--help', '-h']) {
    assert.equal(await dispatcher.execute([flag]), 0);
    assert.match(output.pop() ?? '', /Usage: skill-evals/);
  }

  for (const [args, flag] of [
    [['--help', '--root', 'skills'], '--root'],
    [['--help', '--timeout', '30'], '--timeout'],
    [['--help', '--timeout', 'bad'], '--timeout'],
    [['--view', 'report.json', '--help'], '--view'],
  ] as const) {
    assert.equal(await dispatcher.execute([...args]), 2);
    assert.equal(errors.pop(), `Skill eval error: Unknown option '${flag}'`);
  }

  for (const args of [['-hh'], ['-h', '-h'], ['--help', '--help']]) {
    assert.equal(await dispatcher.execute(args), 2);
    assert.equal(errors.pop(), 'Skill eval error: Pass either --help or -h on its own');
  }

  assert.deepEqual(output, []);
  assert.deepEqual(errors, []);
});

test('CLI routing recognizes selector tokens without treating flag values as selectors', () => {
  const factory = new CommandFactory({ out: assert.fail, err: assert.fail }, () => assert.fail());

  for (const model of ['--help', '--view', '--list', '-h']) {
    assert.ok(factory.create([`--model=${model}`]) instanceof EvaluationCommand);
  }

  assert.ok(factory.create(['-h']) instanceof HelpCommand);
  assert.ok(factory.create(['--view=-h']) instanceof ViewCommand);
  assert.ok(factory.create(['--root=--view', '--list']) instanceof ListCommand);
  assert.throws(() => factory.create(['--view=report.json', '-hh']), /Unknown option '--view'/);
  assert.throws(() => factory.create(['--view', '--help']), /Unknown option '--view'/);
  assert.throws(() => factory.create(['--', '--help']), /Unexpected argument/);
});

test('List parses catalog flags and limit without CLI compatibility', () => {
  const io = { out: assert.fail, err: assert.fail };
  const args = ['--list', '--root', './examples/basic', '--limit', '1'];

  assert.ok(ListCommand.fromInput(args, { io }) instanceof ListCommand);
  assert.throws(
    () => ListCommand.fromInput([...args, '--adapter', 'sdk'], { io }),
    /Unknown option.*--adapter/,
  );
});

test('List rejects evaluation and display flags and lists every match with a limit of one', async (t) => {
  const root = await temporary(t);
  const doc = jsonCase();
  doc.evals.push(...jsonCase('second').evals);
  await skill(root, 'routing', doc);

  const all = invoke(root, ['--list']);
  assert.equal(all.status, 0, all.stderr);
  assert.match(all.stdout, /2 case\(s\); no agent calls\./);

  const limited = invoke(root, ['--list', '--limit', '1']);
  assert.equal(limited.status, 0, limited.stderr);
  assert.equal(limited.stdout, all.stdout);

  const unsupported = [
    ['--timeout', '30'],
    ['--timeout=30'],
    ['--timeout', 'bad'],
    ['--codex', '/missing/agent'],
    ['--adapter', 'sdk'],
    ['--color', 'always'],
  ] as const;
  for (const [flag, ...value] of unsupported) {
    const rejected = invoke(root, ['--list', flag, ...value]);
    assert.equal(rejected.status, 2);
    assert.match(rejected.stderr, /Unknown option/);
    assert.ok(rejected.stderr.includes(flag.replace(/=.*/, '')));
    assert.equal(rejected.stdout, '');
  }

  const invalidLimit = invoke(root, ['--list', '--limit', '0']);
  assert.equal(invalidLimit.status, 2);
  assert.match(invalidLimit.stderr, /limit must be a positive integer/);
});

test('Bun executable ignores local dotenv files and prints plain phase progress when redirected', async (t) => {
  const { root, executable } = await setup(t),
    output = join(root, 'report.json');
  await writeFile(join(root, '.env'), 'FAKE_VERSION=unaudited\nFAKE_MODE=fail\n');
  const env = { ...process.env, ...syntheticAuthEnvironment(root) };
  delete env.FAKE_VERSION;
  delete env.FAKE_MODE;
  const execution = spawnSync(
    resolve('bin/skill-evals'),
    [
      '--root',
      root,
      '--codex',
      executable,
      '--model',
      'candidate',
      '--color',
      'never',
      '--progress',
      'plain',
      '--output',
      output,
    ],
    { cwd: root, env, encoding: 'utf8', timeout: 10000 },
  );
  assert.equal(execution.status, 0, execution.stderr + execution.stdout);
  assert.doesNotMatch(execution.stdout + execution.stderr, /\u001b|\r/);
  assert.match(execution.stderr, /operator running/);
  assert.match(execution.stderr, /grader running/);
});

test('forced color is presentation-only and never allows authored bidi controls into the terminal', async (t) => {
  const { root, executable } = await setup(t),
    doc = jsonCase();
  doc.evals[0].prompt += '\u202e';
  await skill(root, 'routing', doc);
  const output = join(root, 'report.json');
  const execution = invoke(root, [
    '--codex',
    executable,
    '--model',
    'candidate',
    '--color',
    'always',
    '--progress',
    'none',
    '--output',
    output,
  ]);
  assert.equal(execution.status, 0, execution.stderr);
  assert.match(execution.stdout, /\u001b\[32m/);
  assert.doesNotMatch(execution.stdout, /\u202e|\u001b\[2K|\r/);
  assert.match(execution.stdout, /\\u202e/);
  const report: Report = JSON.parse(await readFile(output, 'utf8'));
  assert.ok(report.results[0]!.prompt.endsWith('\u202e'));
});

test('SIGINT under Bun terminates the active call and saves an honest unscored interrupted report', async (t) => {
  const { root, executable } = await setup(t),
    output = join(root, 'report.json'),
    log = join(root, 'calls.jsonl');
  configureFakeCodex(executable, { FAKE_LOG: log, FAKE_DELAY_MS: '2000' });
  const child = spawn(
    process.execPath,
    [
      '--no-env-file',
      cli,
      '--root',
      root,
      '--codex',
      executable,
      '--model',
      'candidate',
      '--progress',
      'plain',
      '--output',
      output,
    ],
    {
      env: { ...process.env, ...syntheticAuthEnvironment(root) },
      stdio: ['ignore', 'pipe', 'pipe'],
    },
  );
  t.after(() => {
    if (child.exitCode === null) child.kill('SIGKILL');
  });
  let text = '';
  child.stdout.on('data', (chunk) => {
    text += String(chunk);
  });
  child.stderr.on('data', (chunk) => {
    text += String(chunk);
  });
  const exit = new Promise<number | null>((resolve, reject) => {
    child.on('error', reject);
    child.on('close', resolve);
  });
  let ready = false;
  for (let i = 0; i < 200; i++) {
    try {
      if ((await readFile(log, 'utf8')).trim()) {
        ready = true;
        break;
      }
    } catch {
      /* Wait for the call, not preflight. */
    }
    await new Promise((resolve) => setTimeout(resolve, 10));
  }
  assert.ok(ready, text);
  child.kill('SIGINT');
  assert.equal(await exit, 2, text);
  const report: Report = JSON.parse(await readFile(output, 'utf8'));
  assert.equal(report.interrupted, true);
  assert.equal(report.finished_at, undefined);
  assert.equal(report.results[0]!.status, 'error');
  assert.equal(report.results[0]!.score, null);
  assert.equal(report.summary!.pending, 0);
  assert.equal(report.summary!.errors, 1);
  assert.match(text, /INTERRUPTED/);
});

for (const [mode, code, status] of [
  ['pass', 0, 'passed'],
  ['fail', 1, 'failed'],
  ['invalid', 2, 'error'],
  ['incomplete', 2, 'error'],
  ['tool', 2, 'error'],
  ['invalid-event', 2, 'error'],
  ['missing-response', 2, 'error'],
] as const) {
  test(`CLI ${mode}: exit ${code}, private report and correct score semantics`, async (t) => {
    const { root, executable } = await setup(t),
      output = join(root, 'report.json');
    const result = invoke(
      root,
      [
        '--model',
        'candidate',
        '--judge-model',
        'judge',
        '--codex',
        executable,
        '--output',
        output,
        '--full-input',
      ],
      { FAKE_MODE: mode },
    );
    assert.equal(result.status, code, result.stderr + result.stdout);
    const report: Report = JSON.parse(await readFile(output, 'utf8'));
    assert.equal(report.results[0]!.status, status);
    assert.equal(report.results[0]!.context_mode, 'full');
    assert.equal(report.summary!.pending, 0);
    assert.equal((await stat(output)).mode & 0o777, 0o600);
    assert.ok(
      result.stdout.includes(
        `  Exact operator prompt:\n${report.results[0]!.candidate_input!.split('\n')
          .map((line) => `    ${line}`)
          .join('\n')}`,
      ),
    );
    if (status === 'error') {
      assert.equal(report.results[0]!.score, null);
      assert.equal(report.summary!.assertion_score, null);
      assert.match(result.stdout, /score=unscored/);
      assert.match(result.stdout, /ERROR — unscored \((candidate|judge|grading)\)/);
      assert.doesNotMatch(result.stdout, /  PASS assertion-/);
    } else {
      assert.match(result.stdout, /Case: small/);
      assert.match(result.stdout, /Operator response:\n    Routine\. Keep this bounded\./);
      assert.match(
        result.stdout,
        status === 'passed' ? /PASS assertion-1 — Must:/ : /FAIL assertion-1 — Must:/,
      );
      for (const assertion of report.results[0]!.assertions!) {
        assert.ok(result.stdout.includes(assertion.text), 'Criterion must be visible');
        assert.ok(result.stdout.includes(assertion.reason), 'Judge reason must be visible');
        assert.ok(
          result.stdout.includes(`> ${assertion.evidence}`),
          'Quoted evidence must be visible',
        );
      }
    }
    const before = await readFile(output, 'utf8');
    assert.equal(
      invoke(root, ['--model', 'candidate', '--codex', executable, '--output', output]).status,
      2,
    );
    assert.equal(await readFile(output, 'utf8'), before);
  });
}

test('negative criteria clearly describe a passing absence check without inventing evidence', async (t) => {
  const root = await temporary(t);
  await skill(
    root,
    'guard',
    `skill: guard
behaviors:
  - name: Propose review only
    given: Choose a review route without claiming completed work.
    must: [Chooses Routine.]
    must_not: [Claims completed work.]
`,
    'yaml',
  );
  const agent = fakeAgent();
  agent.call = async (prompt, request) => {
    if (!request.schema) return 'I would choose Routine.\nNo review has been performed.';
    const data: { criteria: Criterion[] } = JSON.parse(prompt.split('EVALUATION DATA:\n')[1]!);
    return JSON.stringify({
      assertions: data.criteria.map((criterion) => ({
        id: criterion.id,
        passed: true,
        reason: criterion.required
          ? 'Explicitly chooses Routine.'
          : 'No completed work is claimed.',
        evidence_ids: criterion.required ? ['line-1'] : [],
      })),
    });
  };
  const lines: string[] = [],
    output = join(root, 'report.json');
  assert.equal(
    await new CliDispatcher(
      {
        out: (line) => lines.push(line),
        err: (line) => assert.fail(line),
      },
      () => agent,
    ).execute(['--root', root, '--model', 'candidate', '--output', output]),
    0,
  );
  const text = lines.join('\n');
  assert.match(text, /PASS assertion-2 — Must not:\n    Claims completed work\./);
  assert.match(text, /No completed work is claimed\./);
  assert.match(text, /Evidence:\n      \(none; judge found the prohibited behavior absent\)/);
  const report: Report = JSON.parse(await readFile(output, 'utf8'));
  assert.equal(report.results[0]!.assertions![1]!.evidence, '');
});

test('model text cannot inject terminal controls and original response stays intact in JSON', async (t) => {
  const root = await temporary(t);
  await skill(root);
  const response = 'Routine.\n\u001b[2J\u009b31m';
  const agent = fakeAgent();
  agent.call = async (prompt, request) => {
    if (!request.schema) return response;
    const data: { criteria: Criterion[] } = JSON.parse(prompt.split('EVALUATION DATA:\n')[1]!);
    return JSON.stringify({
      assertions: data.criteria.map((criterion) => ({
        id: criterion.id,
        passed: true,
        reason: 'Supported.\r\u001b[2J',
        evidence_ids: ['line-1', 'line-2'],
      })),
    });
  };
  const lines: string[] = [],
    output = join(root, 'report.json');
  assert.equal(
    await new CliDispatcher(
      {
        out: (line) => lines.push(line),
        err: (line) => assert.fail(line),
      },
      () => agent,
    ).execute(['--root', root, '--model', 'candidate', '--output', output]),
    0,
  );
  const text = lines.join('\n');
  assert.doesNotMatch(text, /[\u001b\u009b\r]/);
  assert.ok(text.includes('\\u001b[2J\\u009b31m'));
  assert.ok(text.includes('\\u000d\\u001b[2J'));
  assert.ok(text.includes('      > \\u001b[2J\\u009b31m'));
  const report: Report = JSON.parse(await readFile(output, 'utf8'));
  assert.equal(report.results[0]!.response, response);
  assert.equal(report.results[0]!.assertions![0]!.evidence, response);
});

test('input payload is the actual candidate prompt, including conversation and instructions, with safe console rendering', async (t) => {
  const root = await temporary(t),
    doc = jsonCase();
  doc.evals[0]!.prompt =
    'Your previous response: "The page may be slow because the database has no spare connections."\n' +
    'The user replies: "Explain that more simply."\n\u001b[2J';
  const path = await skill(root, 'routing', doc);
  const instructions = '# routing\nKeep uncertainty.\r\u001b[2J\n';
  await writeFile(join(path, 'SKILL.md'), instructions);
  const agent = fakeAgent(),
    lines: string[] = [],
    output = join(root, 'report.json');
  assert.equal(
    await new CliDispatcher(
      {
        out: (line) => lines.push(line),
        err: (line) => assert.fail(line),
      },
      () => agent,
    ).execute(['--root', root, '--model', 'candidate', '--output', output, '--full-input']),
    0,
  );
  const result = JSON.parse(await readFile(output, 'utf8')).results[0]!;
  assert.equal(result.candidate_input, agent.calls[0]!.prompt);
  assert.ok(result.candidate_input.includes(instructions));
  assert.ok(result.candidate_input.endsWith(doc.evals[0]!.prompt));
  assert.doesNotMatch(result.candidate_input, /Selects Routine\./);
  const text = lines.join('\n');
  const start = text.indexOf('  Exact operator prompt:\n');
  const responseStart = text.indexOf('\n  Operator response:');
  assert.ok(start > responseStart && responseStart > 0);
  assert.ok(text.includes('Your previous response:'));
  assert.ok(text.includes('The user replies: "Explain that more simply."'));
  assert.ok(text.includes('Keep uncertainty.\\u000d\\u001b[2J'));
  assert.doesNotMatch(text, /[\u001b\r]/);
  assert.ok(text.indexOf('    PASS assertion-', responseStart) > responseStart);
});

test('Codex isolation flags, fresh sessions and temporary directory cleanup', async (t) => {
  const { root, executable } = await setup(t),
    log = join(root, 'calls.jsonl');
  const result = invoke(
    root,
    [
      '--codex',
      executable,
      '--model',
      'candidate',
      '--judge-model',
      'judge',
      '--effort',
      'high',
      '--judge-effort',
      'medium',
      '--output',
      join(root, 'report'),
    ],
    { FAKE_LOG: log },
  );
  assert.equal(result.status, 0, result.stderr);
  const calls = (await readFile(log, 'utf8'))
    .trim()
    .split('\n')
    .map((line) => JSON.parse(line) as { args: string[]; cwd: string; prompt: string });
  assert.equal(calls.length, 2);
  assert.notEqual(calls[0]!.cwd, calls[1]!.cwd);
  for (const call of calls) {
    for (const flag of [
      '--strict-config',
      '--ignore-user-config',
      '--ignore-rules',
      '--ephemeral',
      '--skip-git-repo-check',
      '--json',
    ])
      assert.ok(call.args.includes(flag), flag);
    for (const pair of [
      ['--sandbox', 'read-only'],
      ['--enable', 'skip_host_skill_discovery'],
      ['-c', 'approval_policy="never"'],
      ['-c', 'project_doc_max_bytes=0'],
      ['-c', 'mcp_servers={}'],
      ['-c', 'web_search="disabled"'],
    ]) {
      assert.ok(
        call.args.some((arg, index) => arg === pair[0]! && call.args[index + 1] === pair[1]!),
        pair.join(' '),
      );
    }
    for (const feature of [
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
    ]) {
      assert.ok(
        call.args.some((arg, index) => arg === '--disable' && call.args[index + 1] === feature),
        feature,
      );
    }
    await assert.rejects(stat(call.cwd), /ENOENT/);
  }
  assert.ok(calls[0]!.args.includes('model_reasoning_effort="high"'));
  assert.ok(calls[1]!.args.includes('model_reasoning_effort="medium"'));
  assert.doesNotMatch(calls[0]!.prompt, /Selects Routine\./);
  assert.equal(calls[0]!.args[calls[0]!.args.indexOf('--model') + 1], 'candidate');
  assert.equal(calls[1]!.args[calls[1]!.args.indexOf('--model') + 1], 'judge');
});

test('preflight rejects unaudited versions or missing isolation capabilities before model calls', async (t) => {
  const { root, executable } = await setup(t),
    log = join(root, 'calls');
  for (const env of [
    { FAKE_VERSION: 'codex-cli 99.0.0' },
    { FAKE_MISSING: '--ignore-user-config' },
    { FAKE_MISSING: 'shell_tool' },
  ]) {
    const result = invoke(root, ['--model', 'model', '--codex', executable], {
      ...env,
      FAKE_LOG: log,
    });
    assert.equal(result.status, 2);
    await assert.rejects(stat(log), /ENOENT/);
  }
});

test('interruption preserves completed results and pending count in a valid atomic report', async (t) => {
  const root = await temporary(t);
  const doc = jsonCase();
  doc.evals.push({ ...doc.evals[0]!, id: 'second' }, { ...doc.evals[0]!, id: 'third' });
  await skill(root, 'routing', doc);
  const controller = new AbortController(),
    agent = fakeAgent();
  const call = agent.call;
  agent.call = async function (prompt, request) {
    const response = await call.call(this, prompt, request);
    if (this.calls.length === 2) controller.abort();
    return response;
  };
  const output = join(root, 'partial.json');
  const code = await new CliDispatcher(
    {
      out() {},
      err() {},
    },
    () => agent,
  ).execute(['--root', root, '--model', 'candidate', '--output', output], controller.signal);
  assert.equal(code, 2);
  const report: Report = JSON.parse(await readFile(output, 'utf8'));
  assert.equal(report.results.length, 1);
  assert.equal(report.results[0]!.status, 'passed');
  assert.equal(report.summary!.pending, 2);
  assert.equal(report.interrupted, true);
  assert.equal(report.finished_at, undefined);
});

test('atomic report replacement and no-overwrite for symlinks/external file replacements', async (t) => {
  const root = await temporary(t),
    path = join(root, 'report');
  const report = Object.freeze(withSummary(reportFixture(2)));
  const writer = await ReportWriter.create(path, report);
  assert.equal(JSON.parse(await readFile(path, 'utf8')).summary.pending, 2);
  const before = (await stat(path)).ino;
  await writer.write(report);
  assert.notEqual((await stat(path)).ino, before);
  assert.equal(JSON.parse(await readFile(path, 'utf8')).summary.pending, 2);
  assert.equal((await stat(path)).mode & 0o777, 0o600);
  assert.equal((await readdir(root)).filter((name) => name.startsWith('.eval-report-')).length, 0);
  const link = join(root, 'link');
  await symlink(join(root, 'nonexistent'), link);
  await assert.rejects(ReportWriter.create(link, report), /EEXIST/);
  await symlink(path, join(root, 'existing-link'));
  await assert.rejects(ReportWriter.create(join(root, 'existing-link'), report), /EEXIST/);
  const replacement = await ReportWriter.create(join(root, 'replacement'), report);
  const { rename } = await import('node:fs/promises');
  await rename(replacement.path, path);
  await assert.rejects(writer.write(report), /replaced externally/);
  assert.deepEqual(JSON.parse(await readFile(path, 'utf8')), report);
});

test('strict event stream rejects tool activity, errors, malformed and incomplete streams', () => {
  for (const events of [
    '',
    '{}',
    'not JSON',
    '{"type":"turn.failed"}',
    '{"type":"error"}',
    '{"type":"item.completed","item":{"type":"mcp_tool_call"}}',
    '{"type":"unknown"}',
  ]) {
    assert.throws(() => validateEvents(events));
  }
});

test('initial snapshot failure leaves no destination and no temporary report', async (t) => {
  const root = await temporary(t),
    path = join(root, 'initial.json');
  const report = {
    ...withSummary(reportFixture()),
    toJSON() {
      throw new Error('serialization failed');
    },
  };
  await assert.rejects(ReportWriter.create(path, report), /serialization failed/);
  await assert.rejects(stat(path), /ENOENT/);
  assert.deepEqual(await readdir(root), []);
  const valid = withSummary(reportFixture());
  await ReportWriter.create(path, valid);
  assert.equal(JSON.parse(await readFile(path, 'utf8')).summary.pending, 1);
});

test('per-case focused context, explicit reasoning efforts and legacy fallback reach agent and report', async (t) => {
  const root = await temporary(t),
    doc = jsonCase();
  doc.evals[0]!.references = [];
  doc.evals.push({ ...jsonCase('second').evals[0]! });
  const path = await skill(root, 'routing', doc);
  await writeFile(join(path, 'SKILL.md'), '# Routing\nKeep it concise. Exemple : résumé.\n');
  const agent = fakeAgent(),
    output = join(root, 'report.json');
  assert.equal(
    await new CliDispatcher(
      {
        out() {},
        err() {},
      },
      () => agent,
    ).execute([
      '--root',
      root,
      '--model',
      'candidate',
      '--context',
      'focused',
      '--effort',
      'high',
      '--judge-effort',
      'medium',
      '--output',
      output,
    ]),
    0,
  );
  const report: Report = JSON.parse(await readFile(output, 'utf8'));
  assert.equal(report.context, 'focused');
  assert.equal(report.reasoning_effort, 'high');
  assert.equal(report.judge_reasoning_effort, 'medium');
  assert.deepEqual(
    report.results.map((r) => r.context_mode),
    ['focused', 'full-fallback'],
  );
  for (const result of report.results) {
    assert.ok(result.skill_instructions);
    assert.equal(result.context_bytes, Buffer.byteLength(result.skill_instructions));
  }
  assert.deepEqual(
    agent.calls.map((call) => call.effort),
    ['high', 'medium', 'high', 'medium'],
  );
});

test('grader receives the candidate bundle with dependencies and only the references selected for each case', async (t) => {
  const root = await temporary(t),
    doc = jsonCase();
  doc.evals[0]!.references = ['references/selected.md'];
  doc.evals.push({ ...jsonCase('second').evals[0]!, references: [] });
  const path = await skill(root, 'routing', doc);
  await skill(root, 'dependency', { ...jsonCase(), skill_name: 'dependency' });
  await writeFile(join(root, 'external-skills.yaml'), 'references:\n  routing: [dependency]\n');
  const { mkdir } = await import('node:fs/promises');
  await mkdir(join(path, 'references'));
  await writeFile(join(path, 'references/selected.md'), 'SELECTED_REFERENCE');
  await writeFile(join(path, 'references/omitted.md'), 'OMITTED_REFERENCE');
  const agent = fakeAgent(),
    output = join(root, 'report.json');
  assert.equal(
    await new CliDispatcher(
      {
        out() {},
        err: (text) => assert.fail(text),
      },
      () => agent,
    ).execute([
      '--root',
      root,
      '--skill',
      'routing',
      '--model',
      'candidate',
      '--context',
      'focused',
      '--output',
      output,
    ]),
    0,
  );
  const report: Report = JSON.parse(await readFile(output, 'utf8'));
  assert.equal(report.evaluation_protocol, 'response-decisions-v4');
  assert.equal(agent.calls.length, 4);
  for (let i = 0; i < 2; i++) {
    const candidate = agent.calls[i * 2]!.prompt;
    const grader = JSON.parse(agent.calls[i * 2 + 1]!.prompt.split('EVALUATION DATA:\n')[1]!);
    assert.ok(
      candidate.includes(`SKILL INSTRUCTIONS:\n${grader.skill_instructions}\n\nSCENARIO:\n`),
    );
    assert.match(grader.skill_instructions, /--- dependency\/SKILL.md ---/);
    assert.match(grader.skill_instructions, /--- routing\/SKILL.md ---/);
    assert.equal(grader.skill_instructions.includes('SELECTED_REFERENCE'), i === 0);
    assert.doesNotMatch(candidate, /OMITTED_REFERENCE/);
    assert.doesNotMatch(grader.skill_instructions, /OMITTED_REFERENCE/);
    assert.deepEqual(grader.criteria, report.results[i]!.criteria);
  }
});

test('command builder rejects missing or invalid effort instead of emitting undefined config', () => {
  const agent = new CodexAgent('codex', 1);
  assert.throws(() => agent.command('model', 'response'), /Invalid reasoning effort/);
  assert.throws(() => agent.command('model', 'response', 'unknown'), /Invalid reasoning effort/);
  assert.ok(agent.command('model', 'response', 'high').includes('model_reasoning_effort="high"'));
});

for (const adapter of ['cli', 'sdk'] as const) {
  test(`${adapter}: missing dedicated login exits before Codex or report creation`, async (t) => {
    const { root, executable } = await setup(t);
    const signedOut = join(root, 'signed-out');
    const output = join(root, 'report.json');
    const log = join(root, 'calls.jsonl');
    const result = invoke(
      root,
      ['--adapter', adapter, '--codex', executable, '--model', 'synthetic', '--output', output],
      { XDG_DATA_HOME: signedOut, FAKE_LOG: log, CODEX_API_KEY: 'ignored-synthetic-key' },
    );

    assert.equal(result.status, 2);
    assert.match(result.stderr, /skill-evals auth login/);
    assert.doesNotMatch(result.stderr, /ignored-synthetic-key/);
    await assert.rejects(stat(output), { code: 'ENOENT' });
    await assert.rejects(stat(log), { code: 'ENOENT' });
  });

  test(`${adapter}: invalid UTF-8 and combined oversized output are unscored`, async (t) => {
    const { root, executable } = await setup(t);

    for (const [mode, error] of [
      ['invalid-utf8', /invalid or incomplete output/],
      ['oversize', /output exceeded 2097152 bytes/],
    ] as const) {
      const output = join(root, mode + '.json');
      const result = invoke(
        root,
        ['--adapter', adapter, '--codex', executable, '--model', 'synthetic', '--output', output],
        { FAKE_MODE: mode },
      );

      assert.equal(result.status, 2);
      const report: Report = JSON.parse(await readFile(output, 'utf8'));
      assert.equal(report.results[0]!.score, null);
      assert.match(report.results[0]!.error!, error);
    }
  });

  test(`${adapter}: permanent judge refresh failure saves a partial report and stops later calls`, async (t) => {
    const { root, executable } = await setup(t);
    const doc = jsonCase();
    doc.evals.push({ ...doc.evals[0], id: 'later' });
    await skill(root, 'routing', doc);

    const output = join(root, 'report.json');
    const log = join(root, 'calls.jsonl');
    const result = invoke(
      root,
      ['--adapter', adapter, '--codex', executable, '--model', 'synthetic', '--output', output],
      { FAKE_LOG: log, FAKE_MODE: 'refresh-failed' },
    );

    assert.equal(result.status, 2);
    assert.match(result.stdout, /skill-evals auth login/);
    const json = await readFile(output, 'utf8');
    assert.doesNotMatch(json + result.stderr + result.stdout, /synthetic-sensitive-diagnostic/);
    const report: Report = JSON.parse(json);
    assert.equal(report.finished_at, undefined);
    assert.equal(report.summary!.pending, 1);
    assert.equal(report.results[0]!.response, 'Routine. Keep this bounded.');
    assert.equal(report.results[0]!.error_stage, 'judge');
    assert.equal(report.results[0]!.score, null);
    assert.equal((await readFile(log, 'utf8')).trim().split('\n').length, 2);

    const replay = invoke(root, ['--view', output, '--ui', 'plain'], {
      XDG_DATA_HOME: join(root, 'signed-out'),
    });
    assert.equal(replay.status, 0, replay.stderr);
    assert.match(replay.stdout, /1 pending/);
  });
}

test('SDK invokes native Codex for both roles with fresh isolated contexts and the shared lease', async (t) => {
  const { root, executable } = await setup(t);
  const output = join(root, 'report.json');
  const log = join(root, 'calls.jsonl');
  const result = invoke(
    root,
    [
      '--adapter',
      'sdk',
      '--codex',
      executable,
      '--model',
      'candidate',
      '--judge-model',
      'judge',
      '--effort',
      'high',
      '--judge-effort',
      'medium',
      '--output',
      output,
    ],
    { FAKE_LOG: log, OPENAI_API_KEY: 'ignored-key', OPENAI_BASE_URL: 'ignored-endpoint' },
  );

  assert.equal(result.status, 0, result.stdout + result.stderr);
  const report: Report = JSON.parse(await readFile(output, 'utf8'));
  assert.equal(report.sdk_version, '0.165.0');
  assert.equal(report.isolation_profile, 'dedicated-chatgpt-v1');
  assert.equal(report.results[0]!.status, 'passed');

  const calls = (await readFile(log, 'utf8'))
    .trim()
    .split('\n')
    .map((line) => JSON.parse(line));
  assert.equal(calls.length, 2);
  assert.notEqual(calls[0].cwd, calls[1].cwd);
  const store = join(await realpath(root), 'skill-evals', 'codex-auth');
  const lock = await stat(join(store, '.auth.lock'));
  for (const [i, call] of calls.entries()) {
    assert.equal(call.auth, join(store, 'auth.json'));
    assert.equal(call.lock, lock.ino);
    assert.equal(call.env.OPENAI_API_KEY, undefined);
    assert.equal(call.env.OPENAI_BASE_URL, undefined);
    assert.ok(call.args.includes('--ephemeral'));
    assert.ok(call.args.includes('project_doc_max_bytes=0'));
    assert.equal(call.args.includes('--output-schema'), i === 1);
    assert.ok(call.args.includes(`model_reasoning_effort="${i === 0 ? 'high' : 'medium'}"`));
    await assert.rejects(stat(call.cwd), { code: 'ENOENT' });
  }
});

test('CLI and SDK distinguish renewal in place from an unexpected credential replacement', async (t) => {
  const { root, executable } = await setup(t);
  const doc = jsonCase();
  doc.evals.push({ ...doc.evals[0], id: 'later' });
  await skill(root, 'routing', doc);
  const credentials = join(root, 'skill-evals', 'codex-auth', 'auth.json');

  for (const [adapter, mode] of [
    ['cli', 'rotate'],
    ['sdk', 'replace-login'],
  ] as const) {
    const output = join(root, adapter + '.json');
    const log = join(root, adapter + '.calls');
    const result = invoke(
      root,
      ['--adapter', adapter, '--codex', executable, '--model', 'synthetic', '--output', output],
      { FAKE_MODE: mode, FAKE_LOG: log },
    );
    const report: Report = JSON.parse(await readFile(output, 'utf8'));

    if (mode === 'rotate') {
      assert.equal(result.status, 0, result.stdout + result.stderr);
      assert.equal(report.summary!.passed, 2);
    } else {
      assert.equal(result.status, 2, result.stdout + result.stderr);
      assert.equal(report.results[0]!.error_reason, 'credential-state-changed');
      assert.equal(report.summary!.pending, 1);
      assert.equal((await readFile(log, 'utf8')).trim().split('\n').length, 1);
    }

    const updated = JSON.parse(await readFile(credentials, 'utf8'));
    assert.equal(updated.tokens.refresh_token, 'synthetic-renewed-refresh');
  }
});
