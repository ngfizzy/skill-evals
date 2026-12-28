import type { ReactNode } from 'react';

import { useTheme } from '../../common/theme/context.ts';
import { BOLD, ink, toneColor, type Tone } from '../../common/theme/theme.ts';

interface BadgeProps {
  icon: string;
  label: string;
  tone: Tone;
}

export function Badge({ icon, label, tone }: BadgeProps): ReactNode {
  const { colors } = useTheme();
  return <span {...ink(toneColor(colors, tone), BOLD)}>{`${icon} ${label}`}</span>;
}
