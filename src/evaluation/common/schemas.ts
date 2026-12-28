import { z } from 'zod';

import { AGENT_STOP_REASONS } from './agent.ts';

const text = z.string();
const nonempty = text.refine((value) => value.trim().length > 0);
const count = z.int().nonnegative();

const criterionSchema = z.object({
  id: nonempty,
  text: nonempty,
  required: z.boolean(),
});

const evaluationCaseSchema = z.object({
  key: text,
  skill: text,
  id: text,
  title: text,
  prompt: text,
  references: z.array(text).readonly().optional(),
  criteria: z.array(criterionSchema.readonly()).min(1).readonly(),
  source: text,
  source_sha256: text,
});

export const judgeAssertionSchema = z.strictObject({
  id: text,
  passed: z.boolean(),
  reason: nonempty,
  evidence_ids: z.array(text).readonly(),
});

const assertionSchema = z.object({
  ...judgeAssertionSchema.shape,
  ...criterionSchema.shape,
  evidence: text,
});

export const caseResultSchema = evaluationCaseSchema.extend({
  context_mode: z.enum(['full', 'focused', 'full-fallback']).optional(),
  context_bytes: count.optional(),
  skill_sha256: text,
  candidate_input: text.optional(),
  skill_instructions: text.optional(),
  response: text.optional(),
  judgment: text.optional(),
  assertions: z.array(assertionSchema.readonly()).readonly().optional(),
  status: z.enum(['passed', 'failed', 'error']),
  score: z.number().nullable(),
  error: text.optional(),
  error_reason: z.enum(AGENT_STOP_REASONS).optional(),
  error_stage: z.enum(['candidate', 'judge', 'grading']).optional(),
});

export type Criterion = z.infer<typeof criterionSchema>;
export type EvaluationCase = z.infer<typeof evaluationCaseSchema>;
export type Assertion = z.infer<typeof assertionSchema>;
export type JudgeAssertion = z.infer<typeof judgeAssertionSchema>;
export type Judgment = JudgeAssertion & { evidence: string };
export type CaseResult = z.infer<typeof caseResultSchema>;
