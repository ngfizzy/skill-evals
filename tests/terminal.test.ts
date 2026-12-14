import assert from 'node:assert/strict';
import test from 'node:test';

import {
  displaySelector,
  type DisplayOptions,
  type TerminalCapabilities,
  type TerminalIO,
} from '../src/display/index.ts';
import { formatCaseResult } from '../src/display/modes/plain/format.ts';
import { DisplayLifetimeManager } from '../src/display/runners/display-lifetime-manager.ts';
import { PlainDisplayRunner } from '../src/display/runners/modes/plain.ts';
import type { CaseResult, EvaluationCase } from '../src/evaluation/index.ts';
import { withSummary } from '../src/evaluation/report/index.ts';

import { reportFixture } from './helpers/fixture.ts';

const criterion = { id: 'assertion-1', text: 'Keeps uncertainty.', required: true };
const result: CaseResult = {
  key: 'caution/one',
  skill: 'caution',
  id: 'one',
  title: 'Preserves uncertainty',
  prompt: 'Simplify an uncertain explanation.',
  criteria: [criterion],
  source: 'fixture',
  source_sha256: 'fixture',
  skill_sha256: 'fixture',
  candidate_input:
    'Apply the skill.\nSKILL: Keep uncertainty.\nSCENARIO: Simplify this explanation.\nPAYLOAD-END',
  response: 'The cause might be a loose cable. We need to check it.',
  status: 'passed',
  score: 1,
  assertions: [
    {
      ...criterion,
      passed: true,
      reason: 'The response keeps the claim uncertain.',
      evidence_ids: ['line-1'],
      evidence: 'The cause might be a loose cable. We need to check it.',
    },
  ],
};
const strip = (text: string): string => text.replace(/\u001b\[[0-9;]*m/g, '');

function capture(
  overrides: Partial<TerminalCapabilities> = {},
  options: Partial<DisplayOptions> = {},
) {
  const out: string[] = [],
    err: string[] = [],
    status: string[] = [];
  const io: TerminalIO = {
    out: (text) => out.push(text),
    err: (text) => err.push(text),
    terminal: {
      stdoutTTY: true,
      stderrTTY: true,
      columns: 80,
      environment: { TERM: 'xterm-256color' },
      writeStatus: (text) => status.push(text),
      ...overrides,
    },
  };
  const runner = new PlainDisplayRunner(
    io,
    { color: 'auto', progress: 'auto', ...options },
    new DisplayLifetimeManager(io),
  );
  const initial = withSummary(reportFixture(2));
  const report = withSummary({ ...initial, results: [result] });
  return { runner, out, err, status, initial, report };
}

test('plain provider opens a PlainDisplayRunner with detached lifecycle callbacks', async () => {
  const out: string[] = [];
  const err: string[] = [];
  const options: DisplayOptions = {
    ui: 'plain',
    color: 'never',
    progress: 'plain',
    fullInput: false,
  };
  const io: TerminalIO = { out: (text) => out.push(text), err: (text) => err.push(text) };
  const signal = new AbortController().signal;
  const provider = displaySelector.select(options.ui, io.terminal);

  const initialCheckpoint = withSummary(reportFixture());
  const checkpoint = withSummary({ ...initialCheckpoint, results: [result] });
  const runner = await provider.open(
    { kind: 'live', initialCheckpoint, entries: [result], path: 'report.json' },
    options,
    io,
    signal,
    () => {},
  );
  assert.equal(provider, PlainDisplayRunner);
  assert.ok(runner instanceof PlainDisplayRunner);

  const { phase, caseSaved, finish, dispose } = runner;
  phase(result, 'candidate');
  caseSaved(result, checkpoint);
  await finish(checkpoint);
  await dispose();

  assert.match(err.join('\n'), /operator running/);
  assert.match(out.join('\n'), /Report: report\.json/);
  assert.ok(out.join('\n').includes(result.response!));
  assert.match(out.join('\n'), /1 passed, 0 failed, 0 errors, 0 pending/);
});

test('color styles only owned labels; full payload, response and evidence survive narrow wrapping', () => {
  assert.equal(
    strip(formatCaseResult(result, true).join('\n')),
    formatCaseResult(result).join('\n'),
  );
  for (const width of [20, 40, 80]) {
    const lines = formatCaseResult(result, true, width, true).map(strip);
    assert.ok(lines.every((line) => Bun.stringWidth(line) <= width));
    assert.ok(lines.join('').replaceAll(' ', '').includes('PAYLOAD-END'));
    assert.ok(lines.join('').replaceAll(' ', '').includes(result.response!.replaceAll(' ', '')));
  }
  const text = formatCaseResult(result, true).join('\n');
  assert.ok(text.includes('\n    ' + result.response + '\n'));
  assert.ok(text.includes('\n      > ' + result.assertions![0]!.evidence));
  const ownLabels = formatCaseResult(
    { ...result, response: 'Reason: raw text\nEvidence: raw text' },
    true,
  ).join('\n');
  assert.ok(ownLabels.includes('\n    Reason: raw text\n    Evidence: raw text\n'));
});

test('TTY progress tracks actual operator/grader phases, clears around permanent output and stops its timer', (t) => {
  t.mock.timers.enable({ apis: ['setInterval'] });

  const c = capture();
  const earlier = { ...result, key: 'caution/earlier' };
  const initial = withSummary({ ...c.initial, selected_cases: 3, results: [earlier] });
  const saved = withSummary({ ...initial, results: [earlier, result] });
  c.runner.start(initial, 'report.json');
  c.runner.phase(result, 'candidate');
  assert.match(strip(c.status.at(-1)!), /1\/3 complete · case 2\/3/);
  const initialWrites = c.status.length;
  t.mock.timers.tick(1000);
  assert.ok(c.status.length > initialWrites);

  c.runner.phase(result, 'judge');
  assert.ok(c.status.some((text) => text.includes('operator running')));
  assert.ok(c.status.some((text) => text.includes('grader running')));
  assert.ok(c.status.every((text) => text.startsWith('\r\u001b[2K')));
  c.runner.caseSaved(result, saved);
  c.runner.phase({ ...result, key: 'caution/two' }, 'candidate');
  assert.match(strip(c.status.at(-1)!), /2\/3 complete · case 3\/3/);
  c.runner.finish(saved);
  const writes = c.status.length;
  t.mock.timers.tick(1000);
  assert.equal(c.status.length, writes);
  assert.equal(c.err.length, 0);
  assert.ok(c.out.join('\n').includes(result.response!));
  assert.ok(c.out.join('\n').includes(result.assertions![0]!.reason));
  assert.ok(!c.out.join('\n').includes('PAYLOAD-END'));
});

test('redirected output is append-only plain text with phase lines, and forced color never enables cursor motion', () => {
  for (const color of ['auto', 'always'] as const) {
    const c = capture({ stdoutTTY: false, stderrTTY: false }, { color });
    c.runner.start(c.initial, 'report.json');
    c.runner.phase(result, 'candidate');
    c.runner.phase(result, 'judge');
    c.runner.caseSaved(result, c.report);
    c.runner.finish(c.report);
    assert.equal(c.status.length, 0);
    assert.equal(c.err.length, 2);
    assert.doesNotMatch(c.err.join('\n'), /\u001b|\r/);
    if (color === 'auto') assert.doesNotMatch(c.out.join('\n'), /\u001b|\r/);
    else assert.match(c.out.join('\n'), /\u001b\[32m/);
  }
});

test('NO_COLOR and dumb terminals disable automatic styling, and progress none produces no updates', () => {
  for (const environment of [{ TERM: 'xterm', NO_COLOR: '1' }, { TERM: 'dumb' }]) {
    const c = capture({ environment }, { progress: 'none' });
    c.runner.start(c.initial, 'report.json');
    c.runner.phase(result, 'candidate');
    c.runner.caseSaved(result, c.report);
    c.runner.finish(c.report);
    assert.doesNotMatch(c.out.join('\n'), /\u001b/);
    assert.equal(c.status.length, 0);
    assert.equal(c.err.length, 0);
  }
});

test('error and interruption presentation preserves unscored errors and raw model text safely', () => {
  const failed: CaseResult = {
    ...result,
    status: 'error',
    score: null,
    error_stage: 'grading',
    error: 'Invalid JSON\u001b[2J',
    judgment: '{"assertions":\u202e',
  };
  delete failed.assertions;
  const text = formatCaseResult(failed, true, 40).join('\n');
  assert.match(strip(text), /score=unscored/);
  assert.match(strip(text), /Raw judgment \(unvalidated\)/);
  assert.ok(text.includes('\\u202e'));
  assert.doesNotMatch(text, /\u001b\[2J|\u202e|PASS assertion-/);
  const c = capture();
  const initial = withSummary(reportFixture());
  const report = withSummary({ ...initial, interrupted: true, results: [failed] });
  c.runner.start(initial, 'report.json');
  c.runner.caseSaved(failed, report);
  c.runner.finish(report);
  assert.match(strip(c.out.join('\n')), /INTERRUPTED/);
  assert.match(
    strip(c.out.join('\n')),
    /0 passed, 0 failed, 1 errors, 0 pending; assertion score=unscored/,
  );
});

test('small TTY uses a bounded status line while long case identifiers stay complete in permanent output', () => {
  const c = capture({ columns: 20 });
  const entry: EvaluationCase = { ...result, key: 'caution/' + 'long'.repeat(50) };
  c.runner.start(c.initial, 'report.json');
  c.runner.phase(entry, 'candidate');
  for (const value of c.status)
    assert.ok(Bun.stringWidth(strip(value.replace(/^\r\u001b\[2K/, ''))) < 20);
  c.runner.dispose();
});
