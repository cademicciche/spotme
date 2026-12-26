import { useEffect } from 'react';
import { useLocation } from 'react-router-dom';

/**
 * Initializes Preline UI interactive plugins on mount and re-initializes
 * whenever the React Router location changes.
 */
export function PrelineScript() {
  const location = useLocation();

  useEffect(() => {
    let cancelled = false;
    import('preline/non-auto')
      .then((mod) => {
        if (cancelled) return;
        mod.HSStaticMethods?.autoInit();
      })
      .catch(() => {
        // Non-browser / test environments can safely skip DOM plugin auto-init
      });

    return () => {
      cancelled = true;
    };
  }, [location.pathname, location.search]);

  return null;
}
