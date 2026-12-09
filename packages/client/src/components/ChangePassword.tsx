// Form that lets a signed-in user change their password.
import { useState } from 'react';
import './ChangePassword.css';

export default function ChangePassword() {
  const [sending, setSending] = useState(false);
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');

  async function requestLink() {
    setSending(true);
    setMessage('');
    setError('');
    try {
      const response = await fetch('/api/auth/request-password-change', {
        method: 'POST',
      });
      const data = await response.json();
      if (!response.ok)
        throw new Error(data.error || 'Unable to send the email.');
      setMessage(data.message);
    } catch (cause) {
      setError(
        cause instanceof Error ? cause.message : 'Unable to send the email.'
      );
    } finally {
      setSending(false);
    }
  }

  return (
    <div className="change-password">
      <button
        type="button"
        className="secondary-button"
        disabled={sending}
        onClick={requestLink}
      >
        {sending ? 'Sending…' : 'Change password'}
      </button>
      {message && <p role="status">{message}</p>}
      {error && <p role="alert">{error}</p>}
    </div>
  );
}
