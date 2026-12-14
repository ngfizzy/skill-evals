import assert from 'node:assert/strict';
import { join } from 'node:path';
import test from 'node:test';

import {
  CommandFactory,
  EvaluationCommand,
  HelpCommand,
  ListCommand,
  ViewCommand,
} from '../src/cli/commands/index.ts';
import { ParseError } from '../src/cli/commands/common/index.ts';
import { CliDispatcher } from '../src/cli/dispatch.ts';

import { jsonCase, skill, temporary } from './helpers/fixture.ts';

async function dispatch(args: string[]) {
  const output: string[] = [];
  const errors: string[] = [];
  const dispatcher = new CliDispatcher({
    out: (text) => output.push(text),
    err: (text) => errors.push(text),
  });

  const status = await dispatcher.execute(args);

  return { status, stdout: output.join('\n'), stderr: errors.join('\n') };
}

test('evaluation requires an explicit model and validates bounds before starting an agent', () => {
  const factory = new CommandFactory({ out: assert.fail, err: assert.fail });

  for (const [args, expected] of [
    [[], /Live runs require --model MODEL/],
    [['--model', ' '], /must not be empty/],
    [
      ['--model', 'fixture', '--timeout', '+1', '--adapter', 'unknown'],
      /timeout must be a positive integer of at most 2147483/,
    ],
    [['--model', 'fixture', '--adapter', 'unknown'], /Expected one of cli, sdk; got unknown/],
  ] as const) {
    assert.throws(() => factory.withCommand(args, (command) => command.parseInput()), expected);
  }
});

test('View rejects flags outside its own definitions before validating display values', async () => {
  const args = ['--view', 'report.json', '--width', '0'];
  for (const [extraArgs, error] of [
    [['--root', ' '], /Unknown option '--root'/],
    [['--model', 'candidate'], /Unknown option '--model'/],
    [['--list'], /Unknown option '--list'/],
    [['--color', ' '], /Option must not be empty/],
    [[], /width must be a positive integer/],
  ] as const) {
    const result = await dispatch([...args, ...extraArgs]);
    assert.equal(result.status, 2);
    assert.equal(result.stdout, '');
    assert.match(result.stderr, error);
  }
});

test('View checks interactive terminal capabilities before opening the report', async (t) => {
  const reportPath = join(await temporary(t), 'missing.json');
  const result = await dispatch(['--view', reportPath, '--ui', 'interactive']);

  assert.equal(result.status, 2);
  assert.equal(result.stdout, '');
  assert.match(result.stderr, /Interactive UI requires TTY/);
});

test('Help accepts its aliases and rejects flags from other commands', async () => {
  const output: string[] = [];
  const errors: string[] = [];
  const dispatcher = new CliDispatcher({
    out: (text) => output.push(text),
    err: (text) => errors.push(text),
  });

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
  const factory = new CommandFactory({ out: assert.fail, err: assert.fail });
  const select = (args: readonly string[]) =>
    factory.withCommand<unknown>(args, (command) => command);
  const parse = (args: readonly string[]) =>
    factory.withCommand<unknown>(args, (command) => command.parseInput());

  for (const model of ['--help', '--view', '--list', '-h']) {
    assert.ok(select([`--model=${model}`]) instanceof EvaluationCommand);
  }

  assert.ok(select(['-h']) instanceof HelpCommand);
  assert.ok(select(['--root=--view', '--list']) instanceof ListCommand);

  const view = select(['--view=-h']);
  assert.ok(view instanceof ViewCommand);
  assert.equal(view.parseInput().reportPath, '-h');

  assert.throws(() => parse(['--view=report.json', '-hh']), /Unknown option '--view'/);
  assert.throws(() => parse(['--view', '--help']), /Unknown option '--view'/);
  assert.throws(() => parse(['--', '--help']), /Unexpected argument/);
});

test('CLI rejects unknown subcommands before selecting a command', () => {
  const factory = new CommandFactory({ out: assert.fail, err: assert.fail });

  for (const args of [['unknown'], ['unknown', '--model', 'fixture'], ['unknown', '--help']]) {
    assert.throws(() => factory.withCommand(args, () => assert.fail('Selected a command')), {
      name: 'ParseError',
      message: "Unknown command 'unknown'",
    });
  }
});

test('CLI argument failures share ParseError', () => {
  const factory = new CommandFactory({ out: assert.fail, err: assert.fail });

  for (const [args, expected] of [
    [['--unknown'], /Unknown option '--unknown'/],
    [['--view', ''], /Option must not be empty/],
    [['--list', '--limit', '0'], /limit must be a positive integer/],
    [['--help', '-h'], /Pass either --help or -h on its own/],
    [['auth', 'unknown'], /Usage: skill-evals auth/],
  ] as const) {
    assert.throws(
      () => factory.withCommand(args, (command) => command.parseInput()),
      (error) => {
        assert.ok(error instanceof ParseError);
        assert.match(error.message, expected);
        return true;
      },
    );
  }
});

test('List validates numeric bounds and rejects evaluation and display flags', async () => {
  for (const limit of ['-1', '2147484', '1e3']) {
    const result = await dispatch(['--list', `--limit=${limit}`]);
    assert.equal(result.status, 2);
    assert.match(result.stderr, /limit must be a positive integer/);
    assert.equal(result.stdout, '');
  }

  for (const [flag, ...value] of [
    ['--timeout', '30'],
    ['--timeout=30'],
    ['--timeout', 'bad'],
    ['--codex', '/missing/agent'],
    ['--adapter', 'sdk'],
    ['--color', 'always'],
  ] as const) {
    const result = await dispatch(['--list', flag, ...value]);
    assert.equal(result.status, 2);
    assert.match(result.stderr, /Unknown option/);
    assert.ok(result.stderr.includes(flag.replace(/=.*/, '')));
    assert.equal(result.stdout, '');
  }
});

test('List returns every matching case regardless of the run limit and rejects an unknown skill', async (t) => {
  const root = await temporary(t);
  const doc = jsonCase();
  doc.evals.push(...jsonCase('second').evals);
  await skill(root, 'routing', doc);

  const list = (args: string[]) => dispatch(['--list', '--root', root, ...args]);
  for (const limit of ['1', '2147483']) {
    const result = await list(['--limit', limit]);
    assert.equal(result.status, 0, result.stderr);
    assert.equal(
      result.stdout,
      'routing/small\tsmall\nrouting/second\tsecond\n2 case(s); no agent calls.',
    );
  }

  const missing = await list(['--skill', 'missing']);
  assert.equal(missing.status, 2);
  assert.match(missing.stderr, /Unknown skills or cases/);
  assert.equal(missing.stdout, '');
});
