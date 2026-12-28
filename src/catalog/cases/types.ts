import type { Criterion } from '../../evaluation/index.ts';

export interface EvalSource {
  path: string;
  hash: string;
}

export interface CaseContext {
  skill: string;
  source: EvalSource;
}

export interface CaseDraft {
  id: unknown;
  title: unknown;
  prompt: unknown;
  assertions: Criterion[];
  references: unknown;
}

export interface CaseAdmission {
  checkDuplicate(key: string): void;
  checkCapacity(): void;
}

export interface CaseValidation extends CaseAdmission {
  validateReference(reference: string): Promise<void>;
}
