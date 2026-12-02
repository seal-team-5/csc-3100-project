import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import type { FormEvent } from 'react';
import './ChangePassword.css';

export default function ChangePassword() {
  const dialog = useRef<HTMLDialogElement>(null);
  const [open, setOpen] = useState(false);
  useEffect(() => {
    if (!open) return;
    const previous = document.activeElement;
    const element = dialog.current;
    element?.showModal();
    return () => {
      element?.close();
      if (previous instanceof HTMLElement) previous.focus();
    };
  }, [open]);
  const [current, setCurrent] = useState('');
  const [next, setNext] = useState('');
  const [confirm, setConfirm] = useState('');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [message, setMessage] = useState('');
  function close() {
    setOpen(false);
    setCurrent('');
    setNext('');
    setConfirm('');
    setError('');
  }
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (saving) return;
    setError('');
    if (next !== confirm) {
      setError('New passwords do not match.');
      return;
    }
    setSaving(true);
    try {
      const response = await fetch('/api/auth/change-password', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ currentPassword: current, newPassword: next }),
      });
      const data = await response.json();
      if (!response.ok)
        throw new Error(data.error || 'Unable to change password.');
      close();
      setMessage('Password changed.');
    } catch (cause) {
      setError(
        cause instanceof Error ? cause.message : 'Unable to change password.'
      );
    } finally {
      setSaving(false);
    }
  }
  return (
    <div className="change-password">
      <button
        type="button"
        className="secondary-button"
        onClick={() => {
          setMessage('');
          setOpen(true);
        }}
      >
        Change password
      </button>
      {message && <p role="status">{message}</p>}
      {open &&
        createPortal(
          <dialog
            ref={dialog}
            className="change-password-dialog"
            aria-labelledby="change-password-title"
            onCancel={(event) => {
              event.preventDefault();
              if (!saving) close();
            }}
          >
            <form onSubmit={submit}>
              <h2 id="change-password-title">Change password</h2>
              <label htmlFor="current-password">Current password</label>
              <input
                id="current-password"
                type="password"
                autoComplete="current-password"
                required
                value={current}
                onChange={(event) => setCurrent(event.target.value)}
              />
              <label htmlFor="new-password">New password</label>
              <input
                id="new-password"
                type="password"
                autoComplete="new-password"
                required
                minLength={8}
                value={next}
                onChange={(event) => setNext(event.target.value)}
              />
              <small>Use at least 8 characters.</small>
              <label htmlFor="confirm-password">Confirm new password</label>
              <input
                id="confirm-password"
                type="password"
                autoComplete="new-password"
                required
                value={confirm}
                onChange={(event) => setConfirm(event.target.value)}
              />
              {error && <p role="alert">{error}</p>}
              <div className="change-password-actions">
                <button
                  type="button"
                  className="secondary-button"
                  disabled={saving}
                  onClick={close}
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="primary-button"
                  disabled={saving}
                >
                  {saving ? 'Saving…' : 'Save password'}
                </button>
              </div>
            </form>
          </dialog>,
          document.body
        )}
    </div>
  );
}
