/** Presentation-only state names. They never feed grading, reports or exit codes. */
export type CaseState = 'passed' | 'failed' | 'error' | 'running' | 'pending' | 'not-run';
export type RunState = 'running' | 'finished' | 'interrupted' | 'incomplete';
