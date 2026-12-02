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
    throw new Error(error.message);
  }

  return data;
}