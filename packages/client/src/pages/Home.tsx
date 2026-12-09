// Home page; renders the recipe finder.
import { useEffect, useState } from 'react';
import RecipeFinder from './RecipeFinder';

type CurrentUser = {
  id: string;
  username: string;
  email: string;
};

export default function Home() {
  const [user, setUser] = useState<CurrentUser | null>(null);
  // True until we know whether someone is signed in, so the heading does not
  // flash the guest text before switching to "Hello, username!".
  const [checkingUser, setCheckingUser] = useState(true);

  useEffect(() => {
    const controller = new AbortController();
    fetch('/api/auth/me', { signal: controller.signal })
      .then(async (response) => {
        if (response.ok) setUser((await response.json()).user);
      })
      .catch(() => {
        /* Guests can still view the home page. */
      })
      .finally(() => {
        if (!controller.signal.aborted) setCheckingUser(false);
      });

    return () => controller.abort();
  }, []);

  return (
    <RecipeFinder username={user?.username} greetingPending={checkingUser} />
  );
}
