import assert from 'node:assert/strict';
import test from 'node:test';

import { withRunDisplay, type DisplayRunner } from '../src/display/index.ts';
import { withSummary } from '../src/evaluation/report/index.ts';

import { reportFixture } from './helpers/fixture.ts';

for (const stage of ['run', 'finish'] as const) {
  test(`display cleanup preserves a ${stage} failure when disposal also fails`, async () => {
    const report = withSummary(reportFixture(1));
    const primaryError = new Error(`${stage} failed`);
    const calls: string[] = [];
    const errors: string[] = [];
    const runner: DisplayRunner = {
      phase() {},
      caseSaved() {},
      async finish(checkpoint) {
        assert.equal(checkpoint, report);
        calls.push('finish');
        throw primaryError;
      },
      async dispose() {
        calls.push('dispose');
        throw new Error('renderer failed');
      },
    };

    await assert.rejects(
      withRunDisplay(
        async () => {
          calls.push('open');
          return runner;
        },
        { err: (text) => errors.push(text) },
        async () => {
          calls.push('run');
          if (stage === 'run') throw primaryError;
          return report;
        },
      ),
      (error: unknown) => error === primaryError,
    );

    assert.deepEqual(
      calls,
      stage === 'run' ? ['open', 'run', 'dispose'] : ['open', 'run', 'finish', 'dispose'],
    );
    assert.deepEqual(errors, ['Terminal cleanup error: renderer failed']);
  });
}
