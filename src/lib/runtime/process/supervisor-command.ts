import { processEntry } from './entry.ts';

// Descriptor 3 belongs to the launch handshake in the worker and to the result
// channel in the supervisor. The workload inherits neither channel.
const ENTRY = processEntry('supervisor');
export const supervisorArgv = [process.execPath, '--no-env-file', '--no-install', ENTRY] as const;

export function supervisorCommand(command: string[]): string[] {
  return [...supervisorArgv, '--supervisor', String(process.pid), ...command];
}
