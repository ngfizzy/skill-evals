import type { ReactNode } from 'react';

import { ThemeContext, type Theme } from './context.ts';

interface ThemeProviderProps {
  value: Theme;
  children: ReactNode;
}

export function ThemeProvider({ value, children }: ThemeProviderProps): ReactNode {
  return <ThemeContext.Provider value={value}>{children}</ThemeContext.Provider>;
}
