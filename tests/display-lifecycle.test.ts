import assert from 'node:assert/strict';
import test from 'node:test';

import { DisplayLifetimeManager } from '../src/display/runners/display-lifetime-manager.ts';
import { withSummary } from '../src/evaluation/report/index.ts';

import { reportFixture } from './helpers/fixture.ts';

for (const stage of ['run', 'finish'] as const) {
  test(`display cleanup preserves a ${stage} failure when disposal also fails`, async () => {
    const report = withSummary(reportFixture(1));
    const primaryError = new Error(`${stage} failed`);
    const calls: string[] = [];
    const errors: string[] = [];
    const lifetime = new DisplayLifetimeManager({ err: (text) => errors.push(text) });
    const runner = {
      phase() {},
      caseSaved() {},
      async finish(checkpoint: typeof report) {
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
      lifetime.run(runner, async () => {
        calls.push('run');
        if (stage === 'run') throw primaryError;
        return report;
      }),
      (error: unknown) => error === primaryError,
    );

    assert.deepEqual(calls, stage === 'run' ? ['run', 'dispose'] : ['run', 'finish', 'dispose']);
    assert.deepEqual(errors, ['Terminal cleanup error: renderer failed']);
  });
}
