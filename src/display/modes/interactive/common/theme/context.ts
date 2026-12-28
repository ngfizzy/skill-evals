import { createContext, useContext } from 'react';

import type { Palette } from './theme.ts';

export interface Theme {
  colors: Palette;
  color: boolean;
}

export const ThemeContext = createContext<Theme | null>(null);

export function useTheme(): Theme {
  const theme = useContext(ThemeContext);

  if (theme === null) throw new Error('Theme UI requires ThemeProvider');

  return theme;
}
