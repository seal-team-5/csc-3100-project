// Page for requesting and completing a password reset.
import { useEffect, useState } from 'react';
import type { FormEvent } from 'react';
import { Link } from 'react-router-dom';
import './Login.css';

export default function ResetPassword() {
  const [token] = useState(() => {
    const value =
      new URLSearchParams(window.location.hash.slice(1)).get('token') || '';
    return value;
  });
  useEffect(() => {
    window.history.replaceState(
      window.history.state,
      '',
      window.location.pathname
    );
  }, []);
  const [password, setPassword] = useState('');
  const [confirm, setConfirm] = useState('');
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (password !== confirm) {
      setError('Passwords do not match.');
      return;
    }
    setSaving(true);
    setError('');
    try {
      const response = await fetch('/api/auth/reset-password', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ token, newPassword: password }),
      });
      const data = await response.json();
      if (!response.ok)
        throw new Error(data.error || 'Unable to change password.');
      setPassword('');
      setConfirm('');
      setMessage(data.message);
    } catch (cause) {
      setError(
        cause instanceof Error ? cause.message : 'Unable to change password.'
      );
    } finally {
      setSaving(false);
    }
  }

  return (
    <section className="login-page panel">
      <div className="login-heading">
        <h1>Change password</h1>
      </div>
      {message ? (
        <>
          <p role="status">{message}</p>
          <Link to="/login">Go to login</Link>
        </>
      ) : (
        <form onSubmit={submit}>
          <div className="login-field">
            <label htmlFor="new-password">New password</label>
            <input
              id="new-password"
              type="password"
              autoComplete="new-password"
              minLength={8}
              required
              value={password}
              onChange={(event) => setPassword(event.target.value)}
            />
            <small>Use at least 8 characters.</small>
          </div>
          <div className="login-field">
            <label htmlFor="confirm-password">Confirm password</label>
            <input
              id="confirm-password"
              type="password"
              autoComplete="new-password"
              required
              value={confirm}
              onChange={(event) => setConfirm(event.target.value)}
            />
          </div>
          {error && (
            <p className="login-error" role="alert">
              {error}
            </p>
          )}
          {!token && (
            <p className="login-error" role="alert">
              This link is invalid. Request a new link in settings.
            </p>
          )}
          <button
            className="primary-button login-submit"
            disabled={saving || !token}
          >
            {saving ? 'Saving…' : 'Save password'}
          </button>
        </form>
      )}
    </section>
  );
}
