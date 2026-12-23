// Shared by the specs that log something and then read the server. A sheet closes first and its entry is sent
// after (models/outbox), so a read right after the sheet is gone can be too early. Not a spec itself.
import type { Page } from '@playwright/test';

/**
 * Resolves once the app has nothing left to send and its screens show the server's new data (only then does it drop
 * what it sent). An entry the server refused stays, and doesn't count.
 */
export const sent = async (page: Page) => {
  if (page.url() === 'about:blank') return; // the app isn't open yet
  await page.waitForFunction(() =>
    (JSON.parse(localStorage.getItem('centient:outbox') ?? '[]') as { state: string }[]).every(
      i => i.state === 'refused' || i.state === 'clash',
    ),
  );
};
