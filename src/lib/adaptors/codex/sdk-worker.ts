import { Codex } from '@openai/codex-sdk';

import { CodexError } from './errors.ts';
import { CodexEvents } from './events.ts';
import { MAX_SDK_INPUT, readSdkText, sdkTurnSchema } from './sdk-protocol.ts';

if (import.meta.main) {
  try {
    const turn = sdkTurnSchema.parse(JSON.parse(await readSdkText(process.stdin, MAX_SDK_INPUT)));
    const bridge = process.argv[2];
    if (!bridge) throw new Error();

    const sdk = new Codex({
      codexPathOverride: bridge,
      env: { ...process.env } as Record<string, string>,
    });
    const thread = sdk.startThread({ model: turn.model, modelReasoningEffort: turn.effort });
    const { events } = await thread.runStreamed(turn.prompt, { outputSchema: turn.schema });

    const result = new CodexEvents();
    for await (const event of events) result.receive(event);
    process.stdout.write(JSON.stringify({ response: result.finish() }));
  } catch (error) {
    const code = error instanceof CodexError ? error.code : 'operation-failed';
    process.stdout.write(JSON.stringify({ error: code }));
  }
}
