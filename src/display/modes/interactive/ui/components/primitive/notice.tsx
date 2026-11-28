import type { ReactNode } from 'react';

import { useTheme } from '../../../hooks/use-theme.ts';
import { BOLD, ink, toneColor, type Tone } from '../../../theme.ts';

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
