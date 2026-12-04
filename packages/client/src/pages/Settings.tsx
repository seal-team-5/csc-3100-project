import ChangePassword from '../components/ChangePassword';
import { useEffect, useRef, useState } from 'react';
import type { FormEvent } from 'react';
import { useBlocker, useNavigate } from 'react-router-dom';
import { FILTER_GROUPS, ALLERGENS } from '../../../shared/recipeFilters';
import { normalizeAvoidFilters } from '../lib/recipes';
import type { RecipeFilter } from '../lib/recipes';
import { ErrorState, LoadingState, LoginPrompt } from '../components/PageState';
import './Settings.css';

type UnitSystem = 'us' | 'metric';

const typeLabel = (type: string) =>
  FILTER_GROUPS.find((group) => group.type === type)?.label || type;

type Notifications = {
  dailySuggestions: boolean;
  groceryItems: boolean;
  weeklySummary: boolean;
  marketing: boolean;
};

const DEFAULT_NOTIFICATIONS: Notifications = {
  dailySuggestions: true,
  groceryItems: true,
  weeklySummary: false,
  marketing: false,
};

const TEXT_PREFERENCES = [
  {
    key: 'dietaryRestrictions',
    label: 'Dietary Restrictions',
    placeholder: 'e.g. Vegetarian, No shellfish',
  },
  {
    key: 'dislikes',
    label: 'Dislikes',
    placeholder: 'e.g. Blue cheese, Olives',
  },
  {
    key: 'allergies',
    label: 'Allergies',
    placeholder: 'e.g. Peanuts, Dairy',
  },
] as const;

const NOTIFICATION_OPTIONS: {
  key: keyof Notifications;
  title: string;
  description: string;
}[] = [
  {
    key: 'dailySuggestions',
    title: 'Daily recipe suggestions',
    description:
      'Get a fresh recipe match every morning based on your preferences.',
  },
  {
    key: 'groceryItems',
    title: 'New grocery list items',
    description:
      'Receive reminders when a saved recipe adds new pantry staples.',
  },
  {
    key: 'weeklySummary',
    title: 'Weekly meal planning summary',
    description:
      'See a weekly digest of saved recipes and suggested meal plans.',
  },
  {
    key: 'marketing',
    title: 'Marketing and product updates',
    description:
      'Hear about new features, seasonal collections, and partner offers.',
  },
];

// A comparable string of everything the form can change, used to detect
// unsaved edits. Preferred filters are sorted so their order doesn't matter.
type FormValues = {
  username: string;
  servingSize: number;
  location: string;
  unitSystem: UnitSystem;
  preferred: RecipeFilter[];
  textPrefs: Record<string, string>;
  notifications: Notifications;
};
const snapshotOf = (values: FormValues) =>
  JSON.stringify({
    ...values,
    preferred: [...values.preferred].sort((a, b) =>
      `${a.type}:${a.name}`.localeCompare(`${b.type}:${b.name}`)
    ),
    textPrefs: TEXT_PREFERENCES.map(({ key }) => values.textPrefs[key] ?? ''),
  });

const toList = (text: string) =>
  text
    .split(',')
    .map((item) => item.trim())
    .filter(Boolean);

export default function Settings() {
  const navigate = useNavigate();
  const [loading, setLoading] = useState(true);
  const [loggedIn, setLoggedIn] = useState(true);
  const [loadError, setLoadError] = useState('');
  const [attempt, setAttempt] = useState(0);

  const [email, setEmail] = useState('');
  const [username, setUsername] = useState('');
  const [servingSize, setServingSize] = useState(2);
  const [location, setLocation] = useState('');
  const [unitSystem, setUnitSystem] = useState<UnitSystem>('us');
  const [preferred, setPreferred] = useState<RecipeFilter[]>([]);
  const [filterGroups, setFilterGroups] = useState<Record<string, string[]>>(
    {}
  );

  const [textPrefs, setTextPrefs] = useState<Record<string, string>>({});
  const [notifications, setNotifications] = useState<Notifications>(
    DEFAULT_NOTIFICATIONS
  );

  // What the server currently has; null until the settings have loaded.
  const [savedSnapshot, setSavedSnapshot] = useState<string | null>(null);
  const leaving = useRef(false); // true while signing out, so it isn't blocked
  const leaveDialog = useRef<HTMLDialogElement>(null);

  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');

  useEffect(() => {
    const controller = new AbortController();
    async function load() {
      setLoading(true);
      setLoadError('');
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
        const loaded: FormValues = {
          username: data.username ?? '',
          servingSize: data.settings.servingSize,
          location: data.settings.location,
          unitSystem: data.settings.unitSystem,
          preferred: normalizeAvoidFilters(data.settings.preferredFilters),
          textPrefs: Object.fromEntries(
            TEXT_PREFERENCES.map(({ key }) => [
              key,
              (data.settings[key] ?? []).join(', '),
            ])
          ),
          notifications: data.settings.notifications ?? DEFAULT_NOTIFICATIONS,
        };
        setEmail(data.email ?? '');
        setUsername(loaded.username);
        setServingSize(loaded.servingSize);
        setLocation(loaded.location);
        setUnitSystem(loaded.unitSystem);
        setPreferred(loaded.preferred);
        setTextPrefs(loaded.textPrefs);
        setNotifications(loaded.notifications);
        setFilterGroups(recipeData.filterGroups ?? {});
        setSavedSnapshot(snapshotOf(loaded));
      } catch {
        if (!controller.signal.aborted)
          setLoadError('Unable to load your settings. Please try again.');
      } finally {
        if (!controller.signal.aborted) setLoading(false);
      }
    }
    void load();
    return () => controller.abort();
  }, [attempt]);

  const dirty =
    savedSnapshot !== null &&
    snapshotOf({
      username,
      servingSize,
      location,
      unitSystem,
      preferred,
      textPrefs,
      notifications,
    }) !== savedSnapshot;

  // Warn before leaving the app (refresh, close tab) with unsaved changes.
  useEffect(() => {
    if (!dirty) return;
    const warn = (event: BeforeUnloadEvent) => {
      if (leaving.current) return;
      event.preventDefault();
    };
    window.addEventListener('beforeunload', warn);
    return () => window.removeEventListener('beforeunload', warn);
  }, [dirty]);

  // Warn before navigating to another page inside the app.
  const blocker = useBlocker(
    ({ currentLocation, nextLocation }) =>
      dirty &&
      !leaving.current &&
      currentLocation.pathname !== nextLocation.pathname
  );
  useEffect(() => {
    const element = leaveDialog.current;
    if (!element) return;
    if (blocker.state === 'blocked' && !element.open) element.showModal();
    if (blocker.state !== 'blocked' && element.open) element.close();
  }, [blocker.state]);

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
    // Remember exactly what is being saved, so edits made while the request
    // is in flight still count as unsaved.
    const submitted = snapshotOf({
      username,
      servingSize,
      location,
      unitSystem,
      preferred,
      textPrefs,
      notifications,
    });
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
          ...Object.fromEntries(
            TEXT_PREFERENCES.map(({ key }) => [
              key,
              toList(textPrefs[key] ?? ''),
            ])
          ),
          notifications,
        }),
      });
      if (!response.ok) {
        const result = await response.json().catch(() => ({}));
        setError(result.error || 'Unable to save settings.');
        return;
      }
      setSavedSnapshot(submitted);
      setMessage('Settings saved.');
    } catch {
      setError('Cannot reach the server. Please try again.');
    } finally {
      setSaving(false);
    }
  }

  async function handleSignOut() {
    setError('');
    try {
      const response = await fetch('/api/auth/logout', {
        method: 'POST',
        credentials: 'same-origin',
      });
      if (!response.ok) throw new Error('Logout failed');
      leaving.current = true; // signing out should not trigger the warning
      navigate('/login', { replace: true });
    } catch {
      setError('Unable to sign out. Please try again.');
    }
  }

  if (loading)
    return (
      <section className="settings-page">
        <h1>Settings</h1>
        <LoadingState label="Loading settings…" />
      </section>
    );
  if (!loggedIn)
    return (
      <section className="settings-page">
        <h1>Settings</h1>
        <LoginPrompt message="Log in to manage your settings." />
      </section>
    );
  if (loadError)
    return (
      <section className="settings-page">
        <h1>Settings</h1>
        <ErrorState
          message={loadError}
          onRetry={() => setAttempt((value) => value + 1)}
        />
      </section>
    );

  return (
    <section className="settings-page">
      <form id="settings-form" onSubmit={handleSubmit} aria-busy={saving}>
        <div className="settings-header">
          <div className="page-heading">
            <h1>Settings</h1>
            <p className="page-subtitle">
              Manage your profile, preferences, and how Recipe Me works for you.
            </p>
          </div>
          <div className="settings-save">
            {dirty && !saving && (
              <span className="unsaved-badge" role="status">
                <span className="unsaved-dot" aria-hidden="true" />
                Unsaved changes
              </span>
            )}
            <button type="submit" className="primary-button" disabled={saving}>
              {saving ? 'Saving…' : 'Save Changes'}
            </button>
          </div>
        </div>

        {message && <p role="status">{message}</p>}
        {error && <p role="alert">{error}</p>}

        <section
          aria-labelledby="profile-heading"
          className="settings-card panel"
        >
          <h2 id="profile-heading">Profile / Account</h2>
          <p className="section-subtitle">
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

          <ChangePassword />
        </section>

        <section
          aria-labelledby="dietary-heading"
          className="settings-card panel"
        >
          <h2 id="dietary-heading">Recipe Preferences</h2>
          <p className="section-subtitle">
            Checked options start pre-selected in your recipe filters on the
            home page.
          </p>

          {FILTER_GROUPS.filter(
            ({ type }) =>
              type !== 'allergen_possible' &&
              (type === 'allergen' || filterGroups[type]?.length)
          ).map(({ type }) => {
            const names =
              type === 'allergen' ? [...ALLERGENS] : filterGroups[type];
            return (
              <fieldset className="filter-group" key={type}>
                <legend>
                  {type === 'allergen'
                    ? 'Allergies & exclusions'
                    : typeLabel(type)}
                </legend>
                {type === 'allergen' && (
                  <p className="filter-group-help">
                    Checked allergens are hidden from your recipe results.
                  </p>
                )}
                <div className="filter-options">
                  {names.map((name) => (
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
            );
          })}

          {TEXT_PREFERENCES.map(({ key, label, placeholder }) => (
            <div className="settings-field" key={key}>
              <label htmlFor={key}>{label}</label>
              <input
                className="form-control"
                id={key}
                type="text"
                placeholder={placeholder}
                maxLength={500}
                value={textPrefs[key] ?? ''}
                onChange={(e) =>
                  setTextPrefs((current) => ({
                    ...current,
                    [key]: e.target.value,
                  }))
                }
              />
            </div>
          ))}
        </section>

        <section
          aria-labelledby="notifications-heading"
          className="settings-card panel"
        >
          <h2 id="notifications-heading">Email Notifications</h2>
          <p className="section-subtitle">
            Choose how Recipe Me keeps you informed about new matches and
            updates.
          </p>
          <div className="settings-notifications">
            {NOTIFICATION_OPTIONS.map(({ key, title, description }) => (
              <label className="notification-option" key={key}>
                <input
                  type="checkbox"
                  checked={notifications[key]}
                  onChange={(e) =>
                    setNotifications((current) => ({
                      ...current,
                      [key]: e.target.checked,
                    }))
                  }
                />
                <span>
                  <strong>{title}</strong>
                  <small>{description}</small>
                </span>
              </label>
            ))}
          </div>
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

      <dialog
        ref={leaveDialog}
        className="recipe-modal leave-modal"
        aria-labelledby="leave-heading"
        onCancel={(event) => {
          event.preventDefault();
          blocker.reset?.();
        }}
      >
        <div className="leave-modal-body">
          <h2 id="leave-heading">Leave without saving?</h2>
          <p>
            You have unsaved changes on this page. If you leave now, they will
            be lost.
          </p>
          <div className="leave-modal-actions">
            <button
              type="button"
              className="secondary-button"
              onClick={() => blocker.reset?.()}
            >
              Keep editing
            </button>
            <button
              type="button"
              className="primary-button"
              onClick={() => blocker.proceed?.()}
            >
              Leave page
            </button>
          </div>
        </div>
      </dialog>
    </section>
  );
}
