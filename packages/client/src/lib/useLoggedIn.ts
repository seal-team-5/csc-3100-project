// Hook that reports whether the current visitor is signed in.
import { useEffect, useState } from 'react';

/** null = still checking, true = signed in, false = guest. */
export function useLoggedIn(): boolean | null {
  const [loggedIn, setLoggedIn] = useState<boolean | null>(null);

  useEffect(() => {
    const controller = new AbortController();
    fetch('/api/auth/me', { signal: controller.signal })
      .then((response) => {
        if (!controller.signal.aborted) setLoggedIn(response.ok);
      })
      .catch(() => {
        if (!controller.signal.aborted) setLoggedIn(false);
      });
    return () => controller.abort();
  }, []);

  return loggedIn;
}
