import type { ReactNode } from 'react';

import { useTheme } from '../../../hooks/use-theme.ts';
import { BOLD, ink, toneColor, type Tone } from '../../../theme.ts';

interface BadgeProps {
  icon: string;
  label: string;
  tone: Tone;
}

export function Badge({ icon, label, tone }: BadgeProps): ReactNode {
  const { colors } = useTheme();
  return <span {...ink(toneColor(colors, tone), BOLD)}>{`${icon} ${label}`}</span>;
}
