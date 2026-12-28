import { Codex } from '@openai/codex-sdk';

import { CodexEvents } from './events.ts';
import type { CodexTurn } from './sdk-protocol.ts';

export async function runSdkTurn(turn: CodexTurn, bridge: string): Promise<string> {
  const sdk = new Codex({
    codexPathOverride: bridge,
    env: { ...process.env } as Record<string, string>,
  });
  const thread = sdk.startThread({ model: turn.model, modelReasoningEffort: turn.effort });
  const { events } = await thread.runStreamed(turn.prompt, { outputSchema: turn.schema });

  const result = new CodexEvents();
  for await (const event of events) result.receive(event);
  return result.finish();
}
