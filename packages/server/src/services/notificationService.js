// Sends notification and verification emails through Resend.
//create the email service
import { Resend } from 'resend';

export async function sendNotificationEmail({ to, subject, text }) {
  if (!process.env.RESEND_API_KEY || !process.env.EMAIL_FROM) {
    throw new Error('Email notifications are not configured.');
  }

  const resend = new Resend(process.env.RESEND_API_KEY);

  const { data, error } = await resend.emails.send({
    from: process.env.EMAIL_FROM,
    to,
    subject,
    text,
  });

  if (error) {
    const failure = new Error('Email provider rejected the request.');
    const message = String(error.message || '').toLowerCase();
    if (message.includes('testing emails'))
      failure.name = 'ResendTestRecipientRestriction';
    else if (message.includes('domain')) failure.name = 'ResendDomainError';
    else
      failure.name = /^[a-z_]+$/.test(error.name || '')
        ? error.name
        : 'EmailProviderError';
    throw failure;
  }

  return data;
}
