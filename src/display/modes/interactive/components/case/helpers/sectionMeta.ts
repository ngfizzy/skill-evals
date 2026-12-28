import type { ResultSection } from '../../../../../common/case-content/index.ts';

import { formatBytes } from './formatBytes.ts';

export function sectionMeta(
  section: ResultSection,
  collapsed: boolean,
  bytes: number | undefined,
): string | undefined {
  if (section.id === 'raw-judgment')
    return `unvalidated · not a verdict · Enter to ${collapsed ? 'show' : 'hide'}`;
  if (section.id === 'skill' || section.id === 'input') {
    const key = section.id === 'skill' ? 's' : 'p';
    return [
      bytes === undefined ? '' : formatBytes(bytes),
      collapsed ? `hidden · ${key} to show` : `${key} to hide`,
    ]
      .filter(Boolean)
      .join(' · ');
  }
  return collapsed ? 'hidden · Enter to show' : undefined;
}
