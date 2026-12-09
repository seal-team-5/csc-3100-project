// Helper that records test emails so browser tests can open the links.
import { appendFile, readFile, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

// The browser-test server writes every outgoing email here so specs can read
// confirmation links, the way a person would open them from their inbox.
export const emailFile = join(tmpdir(), 'recipeme-browser-test-emails.jsonl');

export async function resetEmails() {
  await writeFile(emailFile, '');
}

export async function recordEmail(email) {
  await appendFile(emailFile, JSON.stringify(email) + '\n');
}

// Waits for an email sent to `to` and returns the first link inside it.
export async function waitForEmailLink(to, timeoutMs = 8000) {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    const lines = (await readFile(emailFile, 'utf8').catch(() => ''))
      .split('\n')
      .filter(Boolean);
    for (const line of lines) {
      const email = JSON.parse(line);
      const link = email.to === to && email.text?.match(/https?:\/\/\S+/)?.[0];
      if (link) return link;
    }
    await new Promise((resolve) => setTimeout(resolve, 100));
  }
  throw new Error(`No email for ${to} within ${timeoutMs}ms`);
}
