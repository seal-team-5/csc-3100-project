import { useEffect, useState } from 'react';
import type { FormEvent } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import type { RecipeFilter } from '../lib/recipes';
import { FILTER_GROUPS } from '../../../shared/recipeFilters';
import './Settings.css';

type UnitSystem = 'us' | 'metric';

const typeLabel = (type: string) =>
  FILTER_GROUPS.find((group) => group.type === type)?.label || type;

export default function Settings() {
  const navigate = useNavigate();
  const [loading, setLoading] = useState(true);
  const [loggedIn, setLoggedIn] = useState(true);
  const [loadError, setLoadError] = useState('');

  const [email, setEmail] = useState('');
  const [username, setUsername] = useState('');
  const [servingSize, setServingSize] = useState(2);
  const [location, setLocation] = useState('');
  const [unitSystem, setUnitSystem] = useState<UnitSystem>('us');
  const [preferred, setPreferred] = useState<RecipeFilter[]>([]);
  const [filterGroups, setFilterGroups] = useState<Record<string, string[]>>(
    {}
  );

  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');

  useEffect(() => {
    const controller = new AbortController();
    async function load() {
      try {
        const [settingsRes, recipesRes] = await Promise.all([
          fetch('/api/settings', { signal: controller.signal }),
          fetch('/api/recipes?view=summary', { signal: controller.signal }),
        ]);
        if (settingsRes.status === 401) {
          setLoggedIn(false);
          return;
        }
        if (!settingsRes.ok || !recipesRes.ok) throw new Error('load failed');
        const data = await settingsRes.json();
        const recipeData = await recipesRes.json();
        if (controller.signal.aborted) return;
        setEmail(data.email ?? '');
        setUsername(data.username ?? '');
        setServingSize(data.settings.servingSize);
        setLocation(data.settings.location);
        setUnitSystem(data.settings.unitSystem);
        setPreferred(data.settings.preferredFilters);
        setFilterGroups(recipeData.filterGroups ?? {});
      } catch {
        if (!controller.signal.aborted)
          setLoadError('Unable to load your settings. Please try again.');
      } finally {
        if (!controller.signal.aborted) setLoading(false);
      }
    }
    void load();
    return () => controller.abort();
  }, []);

  const isPreferred = (type: string, name: string) =>
    preferred.some((f) => f.type === type && f.name === name);

  const togglePreferred = (filter: RecipeFilter) =>
    setPreferred((current) =>
      isPreferred(filter.type, filter.name)
        ? current.filter(
            (f) => f.type !== filter.type || f.name !== filter.name
          )
        : [...current, filter]
    );

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (saving) return;
    setMessage('');
    setError('');
    setSaving(true);
    try {
      const response = await fetch('/api/settings', {
        method: 'PUT',
        credentials: 'same-origin',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          username,
          servingSize,
          location,
          unitSystem,
          preferredFilters: preferred,
        }),
      });
      if (!response.ok) {
        const result = await response.json().catch(() => ({}));
        setError(result.error || 'Unable to save settings.');
        return;
      }
      setMessage('Settings saved.');
    } catch {
      setError('Cannot reach the server. Please try again.');
    } finally {
      setSaving(false);
    }
  }

  async function handleSignOut() {
    await fetch('/api/auth/logout', {
      method: 'POST',
      credentials: 'same-origin',
    }).catch(() => {});
    navigate('/login', { replace: true });
  }

  if (loading) return <p role="status">Loading settings…</p>;
  if (!loggedIn)
    return (
      <section className="settings-page">
        <h1>Settings</h1>
        <p>
          Please <Link to="/login">log in</Link> to manage your settings.
        </p>
      </section>
    );
  if (loadError)
    return (
      <section className="settings-page">
        <h1>Settings</h1>
        <p role="alert">{loadError}</p>
      </section>
    );

  return (
    <section className="settings-page">
      <form id="settings-form" onSubmit={handleSubmit} aria-busy={saving}>
        <div className="settings-header">
          <div>
            <h1>Settings</h1>
            <p>
              Manage your profile, preferences, and how Recipe Me works for you.
            </p>
          </div>
          <button type="submit" className="primary-button" disabled={saving}>
            {saving ? 'Saving…' : 'Save Changes'}
          </button>
        </div>

        {message && <p role="status">{message}</p>}
        {error && <p role="alert">{error}</p>}

        <section
          aria-labelledby="profile-heading"
          className="settings-card panel"
        >
          <h2 id="profile-heading">Profile / Account</h2>
          <p>
            Update the basics that keep your account and recipe experience
            personalized.
          </p>

          <div className="settings-field">
            <label htmlFor="full-name">Username</label>
            <input
              className="form-control"
              id="full-name"
              type="text"
              maxLength={80}
              required
              value={username}
              onChange={(e) => setUsername(e.target.value)}
            />
          </div>

          <div className="settings-field">
            <label htmlFor="email">Email Address</label>
            <input
              className="form-control"
              id="email"
              type="email"
              value={email}
              readOnly
              disabled
            />
          </div>

          <div className="settings-field">
            <label htmlFor="serving-size">Default Serving Size</label>
            <input
              className="form-control"
              id="serving-size"
              type="number"
              min={1}
              max={20}
              step={1}
              value={servingSize}
              onChange={(e) => setServingSize(Number(e.target.value))}
            />
          </div>

          <div className="settings-field">
            <label htmlFor="location">Location</label>
            <input
              className="form-control"
              id="location"
              type="text"
              maxLength={100}
              value={location}
              onChange={(e) => setLocation(e.target.value)}
            />
          </div>

          <div className="settings-field">
            <label htmlFor="unit-system">Preferred Unit System</label>
            <select
              className="form-control"
              id="unit-system"
              value={unitSystem}
              onChange={(e) => setUnitSystem(e.target.value as UnitSystem)}
            >
              <option value="us">US Customary</option>
              <option value="metric">Metric</option>
            </select>
          </div>
        </section>

        <section
          aria-labelledby="dietary-heading"
          className="settings-card panel"
        >
          <h2 id="dietary-heading">Recipe Preferences</h2>
          <p>
            Checked options start pre-selected in your recipe filters on the
            home page.
          </p>

          {FILTER_GROUPS.filter(({ type }) => filterGroups[type]?.length).map(
            ({ type }) => (
              <fieldset className="filter-group" key={type}>
                <legend>{typeLabel(type)}</legend>
                <div className="filter-options">
                  {filterGroups[type].map((name) => (
                    <label
                      key={name}
                      className={`filter-pill ${
                        isPreferred(type, name) ? 'selected' : ''
                      }`}
                    >
                      <input
                        type="checkbox"
                        checked={isPreferred(type, name)}
                        onChange={() => togglePreferred({ type, name })}
                      />
                      {name}
                    </label>
                  ))}
                </div>
              </fieldset>
            )
          )}
        </section>

        <section
          aria-labelledby="notifications-heading"
          className="settings-card panel"
        >
          <h2 id="notifications-heading">Notifications</h2>
          <p>Notification options are coming soon.</p>
        </section>

        <button
          type="button"
          className="secondary-button"
          id="sign-out"
          onClick={handleSignOut}
        >
          Sign Out
        </button>
      </form>
    </section>
  );
}
