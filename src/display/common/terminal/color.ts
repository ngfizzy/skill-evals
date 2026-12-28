import type { DisplayOptions } from '../types.ts';

export function colorEnabled(
  option: DisplayOptions['color'],
  environment: NodeJS.ProcessEnv | undefined,
  isTTY = true,
): boolean {
  return (
    option === 'always' ||
    (option === 'auto' && isTTY && !environment?.NO_COLOR && environment?.TERM !== 'dumb')
  );
}

export function paint(text: string, code: number, enabled: boolean): string {
  return enabled ? `\u001b[${code}m${text}\u001b[0m` : text;
}
