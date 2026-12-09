import { expect, Page, test } from '@playwright/test';

/**
 * The rss plugin against its dev app and packages/dev-backend, which serves
 * two example feeds (see packages/dev-backend/src/seed/rssFixtures.ts): an
 * RSS 2.0 feed of releases and an Atom feed of status updates.
 */

/** Signs in through the dev app's user picker, in this page's own tab. */
async function signInAs(page: Page, name: string, path: string) {
  await page.goto(path);
  await page.getByRole('button', { name: `Sign in as ${name}` }).click();
}

test.describe('rss', () => {
  test('the feeds page lists the items of the first feed', async ({ page }) => {
    await signInAs(page, 'Bob Reader', '/rss');

    await expect(
      page.getByRole('heading', { name: 'Example releases' }),
    ).toBeVisible();
    const release = page.getByRole('link', { name: 'Release 2.1.0' });
    await expect(release).toBeVisible();
    await expect(release).toHaveAttribute(
      'href',
      'https://example.test/releases/2.1.0',
    );
    await expect(release).toHaveAttribute('target', '_blank');
    await expect(
      page.getByRole('link', { name: 'Release 2.0.0' }),
    ).toBeVisible();

    // The summary keeps its formatting.
    await expect(
      page.locator('strong', { hasText: 'feed caching' }),
    ).toBeVisible();
  });

  test('summaries are sanitized and links are hardened', async ({ page }) => {
    const dialogs: string[] = [];
    page.on('dialog', dialog => {
      dialogs.push(dialog.message());
      void dialog.dismiss();
    });
    await signInAs(page, 'Bob Reader', '/rss');

    // The feed has a <script> in the first summary; it must not run or show.
    await expect(
      page.getByRole('link', { name: 'Release 2.1.0' }),
    ).toBeVisible();
    await expect(page.getByText("alert('xss')")).toHaveCount(0);
    expect(dialogs).toEqual([]);

    const docs = page.getByRole('link', { name: 'documentation' });
    await expect(docs).toHaveAttribute('rel', 'noopener noreferrer');
    await expect(docs).toHaveAttribute('target', '_blank');
  });

  test('switch to the Atom feed with the picker', async ({ page }) => {
    await signInAs(page, 'Alice Owner', '/rss');
    await expect(
      page.getByRole('link', { name: 'Release 2.1.0' }),
    ).toBeVisible();

    await page.getByRole('button', { name: 'Feed' }).click();
    await page.getByRole('option', { name: 'Example status' }).click();

    await expect(page).toHaveURL(/feed=status/);
    await expect(
      page.getByRole('heading', { name: 'Example status' }),
    ).toBeVisible();
    await expect(
      page.getByRole('link', { name: 'Incident resolved: slow builds' }),
    ).toBeVisible();
    await expect(
      page.getByRole('link', { name: 'Release 2.1.0' }),
    ).toBeHidden();
  });

  test('a feed can be opened directly from the URL', async ({ page }) => {
    await signInAs(page, 'Bob Reader', '/rss?feed=status');
    await expect(
      page.getByRole('link', { name: 'Investigating slow builds' }),
    ).toBeVisible();
  });

  test('the home page widget shows the configured feed', async ({ page }) => {
    await signInAs(page, 'Bob Reader', '/home');
    await expect(
      page.getByRole('link', { name: 'Release 2.1.0' }),
    ).toBeVisible();
  });
});
