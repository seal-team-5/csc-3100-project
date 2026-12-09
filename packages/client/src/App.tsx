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
import ResetPassword from './pages/ResetPassword';
import Favorites from './pages/Favorites';
import Settings from './pages/Settings';
import NotFound from './pages/NotFound';
import ErrorBoundary from './components/ErrorBoundary';
import './App.css';
import './pages/History.css';
import Coffee from './pages/Coffee';

function Layout() {
  const location = useLocation();
  const [loggedIn, setLoggedIn] = useState(false);

  // Re-check the session whenever the route changes, ex) after login/logout)
  useEffect(() => {
    const controller = new AbortController();
    fetch('/api/auth/me', { signal: controller.signal })
      .then((response) => setLoggedIn(response.ok))
      .catch(() => {
        // ignore aborted & failed requests
      });
    return () => controller.abort();
  }, [location.pathname]);

  const pages = [
    'Home',
    'Grocery List',
    'History',
    'Favorites',
    'Settings',
    ...(loggedIn ? [] : ['Login']),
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
            <NavLink
              key={page}
              end
              to={
                page === 'Home'
                  ? '/'
                  : `/${page.toLowerCase().replaceAll(' ', '-')}`
              }
            >
              {page}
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
      { path: '/favorites', element: <Favorites /> },
      { path: '/settings', element: <Settings /> },
      { path: '/coffee', element: <Coffee /> },
      { path: '/login', element: <Login /> },
      { path: '/reset-password', element: <ResetPassword /> },
      { path: '*', element: <NotFound /> },
    ],
  },
]);

function App() {
  return <RouterProvider router={router} />;
}

export default App;
