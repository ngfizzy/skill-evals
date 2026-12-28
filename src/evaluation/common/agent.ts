export interface AgentRequest {
  model: string;
  schema?: object;
  effort?: string;
  signal?: AbortSignal;
}

export interface Agent {
  version: string;
  provenance?: { isolation_profile: string; sdk_version?: string };
  preflight(signal?: AbortSignal): Promise<void>;
  call(prompt: string, request: AgentRequest): Promise<string>;
}

export interface ModelSettings {
  model: string;
  effort: string;
}

export const AGENT_STOP_REASONS = [
  'login-required',
  'credential-state-changed',
  'cleanup-required',
] as const;
export type AgentStopReason = (typeof AGENT_STOP_REASONS)[number];

export class AgentCallError extends Error {
  constructor(
    message: string,
    readonly reason?: AgentStopReason,
  ) {
    super(message);
  }
}

export function agentErrorReason(error: unknown): { error_reason?: AgentStopReason } {
  return error instanceof AgentCallError && error.reason ? { error_reason: error.reason } : {};
}
