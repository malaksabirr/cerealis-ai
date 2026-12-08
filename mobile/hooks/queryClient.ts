import { focusManager, QueryClient } from '@tanstack/react-query';
import { AppState, Platform, type AppStateStatus } from 'react-native';

import { isApiError } from '@/services/errors';

/** Ne réessaie que ce qui peut se résoudre seul (réseau, délai, 5xx). Jamais un 4xx. */
export function shouldRetry(failureCount: number, error: unknown): boolean {
  if (!isApiError(error)) return failureCount < 1;
  switch (error.kind) {
    case 'network':
    case 'timeout':
    case 'gateway':
    case 'server':
      return failureCount < 2;
    case 'not_ready':
      return failureCount < 1;
    default:
      return false;
  }
}

export function createQueryClient(): QueryClient {
  return new QueryClient({
    defaultOptions: {
      queries: {
        staleTime: 5 * 60 * 1000,
        gcTime: 24 * 60 * 60 * 1000,
        retry: shouldRetry,
        retryDelay: (n) => Math.min(1000 * 2 ** n, 8000),
      },
      mutations: { retry: false },
    },
  });
}

/** En React Native, le « focus » correspond au retour de l'application au premier plan. */
export function bindAppFocus(): () => void {
  const sub = AppState.addEventListener('change', (status: AppStateStatus) => {
    if (Platform.OS !== 'web') focusManager.setFocused(status === 'active');
  });
  return () => sub.remove();
}
