import { useSyncExternalStore } from 'react';

const NARROW_QUERY = '(width < 48rem)';

export function useNarrow(): boolean {
  return useSyncExternalStore(
    (onChange) => {
      const query = window.matchMedia(NARROW_QUERY);
      query.addEventListener('change', onChange);
      return () => {
        query.removeEventListener('change', onChange);
      };
    },
    () => window.matchMedia(NARROW_QUERY).matches,
  );
}
