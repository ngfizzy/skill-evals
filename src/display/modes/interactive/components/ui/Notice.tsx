import type { ReactNode } from 'react';

import { useTheme } from '../../common/theme/context.ts';
import { BOLD, ink, toneColor, type Tone } from '../../common/theme/theme.ts';

/** Owned explanatory line for waiting or missing content; never used for recorded text. */
export function Notice({
  icon,
  tone,
  children,
}: {
  icon: string;
  tone: Tone;
  children: string;
}): ReactNode {
  const { colors } = useTheme();
  return (
    <text wrapMode="word">
      <span {...ink(toneColor(colors, tone), BOLD)}>{icon} </span>
      <span {...ink(colors.muted)}>{children}</span>
    </text>
  );
}
