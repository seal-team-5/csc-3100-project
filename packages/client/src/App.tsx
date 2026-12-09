// Top-level React component: defines the router and page routes.
import { useEffect, useState } from 'react';
import {
  createBrowserRouter,
  RouterProvider,
  NavLink,
  Outlet,
  useLocation,
} from 'react-router-dom';
import Home from './pages/Home';
import History from './pages/History';
import GroceryList from './pages/GroceryList';
import Login from './pages/Login';
import VerifyEmail from './pages/VerifyEmail';
import ResetPassword from './pages/ResetPassword';
import Profile, { ProfileRedirect } from './pages/Profile';
import Settings from './pages/Settings';
import NotFound from './pages/NotFound';
import Coffee from './pages/Coffee';
import ErrorBoundary from './components/ErrorBoundary';
import './App.css';
import './pages/History.css';

function Layout() {
  const location = useLocation();
  const [userId, setUserId] = useState<string | null>(null);

  // Re-check the session whenever the route changes, ex) after login/logout)
  useEffect(() => {
    const controller = new AbortController();
    const { signal } = controller;
    fetch('/api/auth/me', { signal })
      .then(async (response) => {
        if (signal.aborted) return;
        if (!response.ok) return setUserId(null);
        const data: { user: { id: string } } = await response.json();
        if (!signal.aborted) setUserId(data.user.id);
      })
      .catch(() => {
        // ignore aborted & failed requests
      });
    return () => controller.abort();
  }, [location.pathname]);

  const pages = [
    { label: 'Home', to: '/' },
    { label: 'Grocery List', to: '/grocery-list' },
    { label: 'History', to: '/history' },
    ...(userId ? [{ label: 'Profile', to: `/profile/${userId}` }] : []),
    { label: 'Settings', to: '/settings' },
    ...(userId ? [] : [{ label: 'Login', to: '/login' }]),
  ];
  return (
    <>
      <nav className="navbar">
        <div className="navbar-brand">
          <img src="/favicon.svg" alt="" className="navbar-icon" />
          <h2>RecipeMe</h2>
        </div>
        <div className="nav-links">
          {pages.map((page) => (
            <NavLink key={page.label} end to={page.to}>
              {page.label}
            </NavLink>
          ))}
        </div>
      </nav>
      <main className="app-content">
        <ErrorBoundary key={location.pathname}>
          <Outlet />
        </ErrorBoundary>
      </main>
    </>
  );
}

// A data router (instead of <BrowserRouter>) is required for useBlocker, which
// the Settings page uses to warn about unsaved changes.
const router = createBrowserRouter([
  {
    element: <Layout />,
    children: [
      { path: '/', element: <Home /> },
      { path: '/grocery-list', element: <GroceryList /> },
      { path: '/history', element: <History /> },
      { path: '/profile', element: <ProfileRedirect /> },
      { path: '/profile/:id', element: <Profile /> },
      // The Favorites page now lives on the profile page.
      { path: '/favorites', element: <ProfileRedirect /> },
      { path: '/settings', element: <Settings /> },
      { path: '/coffee', element: <Coffee /> },
      { path: '/login', element: <Login /> },
      { path: '/verify-email', element: <VerifyEmail /> },

      { path: '/reset-password', element: <ResetPassword /> },
      { path: '*', element: <NotFound /> },
    ],
  },
]);

function App() {
  return <RouterProvider router={router} />;
}

export default App;
