export { resultSections, verdictItems } from './case-content/index.ts';
export type { ResultSection, VerdictItem } from './case-content/index.ts';
export {
  colorEnabled,
  paint,
  usesLiveProgress,
  writeRunSummary,
  writeStatusLine,
} from './terminal/index.ts';
export type { TerminalCapabilities, TerminalIO } from './terminal/index.ts';
export type {
  DisplayInput,
  DisplayOptions,
  LiveDisplayInput,
  ReplayDisplayInput,
  DisplayRunner,
  DisplayWork,
} from './types.ts';
