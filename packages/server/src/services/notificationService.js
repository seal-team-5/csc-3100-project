// Sends notification and verification emails through Resend.
//create the email service
import { Resend } from 'resend';
import nodemailer from 'nodemailer';

// Gmail SMTP is used when GMAIL_USER and GMAIL_APP_PASSWORD are set; otherwise
// the Resend settings below are used. The transporter is reused between calls.
let gmailTransport;
async function sendWithGmail({ to, subject, text }) {
  gmailTransport ??= nodemailer.createTransport({
    host: 'smtp.gmail.com',
    port: 465,
    secure: true,
    auth: {
      user: process.env.GMAIL_USER,
      pass: process.env.GMAIL_APP_PASSWORD,
    },
  });
  try {
    return await gmailTransport.sendMail({
      from: `RecipeMe <${process.env.GMAIL_USER}>`,
      to,
      subject,
      text,
    });
  } catch (error) {
    // Provider details are not passed on; the error name says what went wrong.
    const failure = new Error('Email provider rejected the request.');
    failure.name = error.code === 'EAUTH' ? 'GmailAuthError' : 'GmailError';
    throw failure;
  }
}

export async function sendNotificationEmail({ to, subject, text }) {
  if (process.env.GMAIL_USER && process.env.GMAIL_APP_PASSWORD) {
    return sendWithGmail({ to, subject, text });
  }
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
