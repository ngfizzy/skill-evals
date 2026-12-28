import type { ReactNode } from 'react';

import { ViewBoundary } from './ui/screen/components/index.ts';
import { Screen, type ScreenProps } from './ui/screen/index.ts';

export interface AppProps extends ScreenProps {
  onFailure(this: void, error: unknown): void;
}

export function App({ onFailure, ...screenProps }: AppProps): ReactNode {
  return (
    <ViewBoundary onFailure={onFailure}>
      <Screen {...screenProps} />
    </ViewBoundary>
  );
}
