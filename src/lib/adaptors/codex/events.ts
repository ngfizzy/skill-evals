import { mapping } from '../../common/index.ts';

import { CodexError } from './errors.ts';

export function validateEvents(events: string): void {
  const stream = new CodexEvents();

  for (const line of events.split('\n').filter((line) => line.trim())) {
    try {
      stream.receive(JSON.parse(line));
    } catch (error) {
      if (error instanceof CodexError) throw error;
      throw new CodexError('invalid-output');
    }
  }

  stream.finish();
}

export class CodexEvents {
  private completed = false;
  private response?: string;

  receive(input: unknown): void {
    const event = mapping(input);
    const type = event.type;

    if (this.completed) throw new CodexError('invalid-output');
    if (type === 'error' || type === 'turn.failed') throw new CodexError('turn-failed');

    if (type === 'item.started' || type === 'item.completed') {
      const item = mapping(event.item);
      if (item.type !== 'agent_message' && item.type !== 'reasoning')
        throw new CodexError('tool-activity');

      if (item.type === 'agent_message' && type === 'item.completed') {
        if (typeof item.text !== 'string') throw new CodexError('invalid-output');
        this.response = item.text.trim();
      }

      return;
    }

    if (type === 'turn.completed') this.completed = true;
    else if (type !== 'thread.started' && type !== 'turn.started')
      throw new CodexError('invalid-output');
  }

  finish(): string {
    if (!this.completed || !this.response) throw new CodexError('invalid-output');
    return this.response;
  }
}
