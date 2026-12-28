import { helpOption, type Selector } from '../common/parse.ts';

export function helpSelector(): Selector {
  return { option: helpOption(), allowed: {} };
}
