import type { ReportData } from './schema.ts';

export interface Summary {
  passed: number;
  failed: number;
  errors: number;
  pending: number;
  assertion_score: number | null;
}

export type Report = ReportData & { summary?: Readonly<Summary> };

export type ReportCheckpoint = Readonly<Report & { summary: Readonly<Summary> }>;
