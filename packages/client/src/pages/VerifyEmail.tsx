// Page that finishes sign-up after the user opens the email link.
import { useEffect, useState } from 'react';
import type { FormEvent } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import './Login.css';

export default function VerifyEmail() {
  const navigate = useNavigate();
  const [token] = useState(
    () => new URLSearchParams(window.location.hash.slice(1)).get('token') || ''
  );
  const [password, setPassword] = useState('');
  const [confirmation, setConfirmation] = useState('');
  const [error, setError] = useState('');
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    window.history.replaceState(
      window.history.state,
      '',
      window.location.pathname
    );
  }, []);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (submitting) return;
    if (password !== confirmation) {
      setError('Passwords do not match.');
      return;
    }
    setError('');
    setSubmitting(true);
    try {
      const response = await fetch('/api/auth/verify-email', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ token, password }),
      });
      const data = await response.json();
      if (!response.ok)
        throw new Error(data.error || 'Unable to create account.');
      navigate('/', { replace: true });
    } catch (cause) {
      setError(
        cause instanceof Error ? cause.message : 'Unable to create account.'
      );
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <section className="login-page panel">
      <div className="login-heading">
        <h1>Confirm your email</h1>
        <p>Choose a password to finish creating your account.</p>
      </div>
      {!token ? (
        <p className="login-error">
          This link is invalid. <Link to="/login">Sign up again</Link> to
          request a new one.
        </p>
      ) : (
        <form onSubmit={submit} aria-busy={submitting}>
          <div className="login-field">
            <label htmlFor="new-password">Password</label>
            <input
              className="form-control"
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
              className="form-control"
              id="confirm-password"
              type="password"
              autoComplete="new-password"
              required
              value={confirmation}
              onChange={(event) => setConfirmation(event.target.value)}
            />
          </div>
          {error && (
            <p role="alert" className="login-error">
              {error}
            </p>
          )}
          <button className="primary-button login-submit" disabled={submitting}>
            {submitting ? 'Creating account…' : 'Confirm and sign in'}
          </button>
        </form>
      )}
    </section>
  );
}
