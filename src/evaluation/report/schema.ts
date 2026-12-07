import { z } from 'zod';

import { canonicalGitUrl } from '../../catalog/sources/common/index.ts';
import { caseResultSchema } from '../common/schemas.ts';

const LOWERCASE_SHA1_COMMIT_ID_PATTERN = /^[a-f0-9]{40}$/u;
const text = z.string();

const gitSourceSchema = z.strictObject({
  url: text.refine((url) => {
    try {
      return canonicalGitUrl(url) === url;
    } catch {
      return false;
    }
  }),
  commit: text.regex(LOWERCASE_SHA1_COMMIT_ID_PATTERN),
});

export const reportSchema = z.object({
  version: z.literal(1),
  mode: z.literal('response-only'),
  evaluation_protocol: z.enum(['response-decisions-v3', 'response-decisions-v4']),
  started_at: text,
  finished_at: text.optional(),
  interrupted: z.boolean().optional(),
  agent_version: text,
  sdk_version: text.optional(),
  isolation_profile: text.optional(),
  model: text,
  judge_model: text,
  timeout_seconds: z.int().positive(),
  context: z.enum(['full', 'focused']),
  reasoning_effort: text,
  judge_reasoning_effort: text,
  selected_cases: z.int().nonnegative(),
  git_sources: z.array(gitSourceSchema.readonly()).readonly().optional(),
  results: z.array(caseResultSchema.readonly()).readonly(),
});

export type ReportData = z.infer<typeof reportSchema>;
