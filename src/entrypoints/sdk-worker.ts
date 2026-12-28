import { CodexError } from '../lib/adaptors/codex/errors.ts';
import { MAX_SDK_INPUT, readSdkText, sdkTurnSchema } from '../lib/adaptors/codex/sdk-protocol.ts';
import { runSdkTurn } from '../lib/adaptors/codex/sdk-worker.ts';

if (import.meta.main) {
  try {
    const turn = sdkTurnSchema.parse(JSON.parse(await readSdkText(process.stdin, MAX_SDK_INPUT)));
    const bridge = process.argv[2];
    if (!bridge) throw new Error();

    process.stdout.write(JSON.stringify({ response: await runSdkTurn(turn, bridge) }));
  } catch (error) {
    const code = error instanceof CodexError ? error.code : 'operation-failed';
    process.stdout.write(JSON.stringify({ error: code }));
  }
}
