import { expect, Page, test } from '@playwright/test';

/**
 * A page from creation to search, against the dev app and
 * packages/dev-backend, which has example pages and these users:
 *
 * - Alice Owner is in the SRE group, so she may create and publish pages;
 * - Bob Reader is in no group, so he reads what is public or shared with him.
 *
 * Alice writes a page, publishes it and shares it; Bob finds it, loses access
 * when it is restricted and regains it when it is shared with him. The page's
 * title and a word in its text are new on each run, so the tests can rerun
 * against a backend that is still running.
 */

const id = Math.random().toString(36).slice(2, 7);
const title = `Rollback guide ${id}`;
const uniqueWord = `rollbackzz${id}`;
const body = `Roll back a bad deploy with the ${uniqueWord} procedure.`;

/** Signs in through the dev app's user picker, in this page's own tab. */
async function signInAs(page: Page, name: string, path: string) {
  await page.goto(path);
  await page.getByRole('button', { name: `Sign in as ${name}` }).click();
}

/** The pages tree in the index and read view's navigation. */
const tree = (page: Page) => page.getByRole('navigation', { name: 'Pages' });

/** Searches for the word in the dev app's search page. */
async function search(page: Page, term: string) {
  await page.goto(`/search?query=${encodeURIComponent(term)}`);
}

test.describe.serial('pages', () => {
  test('browse the example pages', async ({ page }) => {
    await signInAs(page, 'Bob Reader', '/pages');

    await expect(
      tree(page).getByRole('link', { name: 'Engineering handbook' }),
    ).toBeVisible();
    await tree(page)
      .getByRole('link', { name: 'Onboarding checklist' })
      .click();
    await expect(
      page.getByRole('heading', { name: 'Onboarding checklist' }),
    ).toBeVisible();
    await expect(page.getByText(/Request your laptop/)).toBeVisible();

    // Bob can read it, but not change it.
    await expect(page.getByRole('link', { name: 'Edit' })).toBeHidden();
    // He is not in SRE, so the restricted planning page is hidden from him.
    await expect(
      tree(page).getByRole('link', { name: 'Quarterly planning notes' }),
    ).toBeHidden();
  });

  test('create, edit and publish a page', async ({ page }) => {
    await signInAs(page, 'Alice Owner', '/pages');

    await page.getByRole('button', { name: 'New page' }).click();
    await page.getByLabel('Title').fill(title);
    await page.getByRole('button', { name: 'Create' }).click();

    // The editor opens on the new page.
    await expect(page).toHaveURL(/\/edit$/);
    await page.getByLabel('Page content').click();
    await page.keyboard.type(body);
    await expect(page.getByRole('status')).toHaveText('All changes saved');
    await page.getByRole('button', { name: 'Done' }).click();

    // The page is a draft until it is published.
    await expect(page.getByRole('heading', { name: title })).toBeVisible();
    await expect(page.getByText(body)).toBeVisible();
    await expect(
      tree(page)
        .getByRole('listitem')
        .filter({ hasText: title })
        .getByText('Draft'),
    ).toBeVisible();
    await page.getByRole('button', { name: 'Publish' }).click();
    await expect(page.getByRole('button', { name: 'Publish' })).toBeHidden();
    await expect(page.getByText('Published', { exact: true })).toBeVisible();
  });

  test('another user reads and finds the published page', async ({ page }) => {
    await signInAs(page, 'Bob Reader', '/pages');

    await tree(page).getByRole('link', { name: title }).click();
    await expect(page.getByText(body)).toBeVisible();
    await expect(page.getByRole('link', { name: 'Edit' })).toBeHidden();

    // The search collator runs every few seconds in the dev backend.
    await expect(async () => {
      await search(page, uniqueWord);
      await expect(page.getByRole('link', { name: title })).toBeVisible({
        timeout: 2_000,
      });
    }).toPass({ timeout: 45_000 });
  });

  test('restrict the page, then share it with the other user', async ({
    page,
    browser,
  }) => {
    await signInAs(page, 'Alice Owner', '/pages');
    await tree(page).getByRole('link', { name: title }).click();

    // Restricted: only Alice and the people she adds may read it.
    await page.getByRole('button', { name: 'More actions' }).click();
    await page.getByRole('menuitem', { name: 'Share' }).click();
    await page.getByText(/Only its owner/).click();
    await page.getByRole('button', { name: 'Save' }).click();
    await expect(page.getByText('Restricted', { exact: true })).toBeVisible();

    // Bob, in his own browser session, no longer sees it, here or in search.
    const bobContext = await browser.newContext();
    const bob = await bobContext.newPage();
    await signInAs(bob, 'Bob Reader', '/pages');
    await expect(
      tree(bob).getByRole('link', { name: 'Engineering handbook' }),
    ).toBeVisible();
    await expect(tree(bob).getByRole('link', { name: title })).toBeHidden();
    await search(bob, uniqueWord);
    await expect(bob.getByText(/no results/i)).toBeVisible();

    // Alice shares it with Bob as a viewer.
    await page.getByRole('button', { name: 'More actions' }).click();
    await page.getByRole('menuitem', { name: 'Share' }).click();
    await page
      .getByRole('combobox', { name: 'Add a user or group' })
      .fill('bob');
    await page.getByRole('option', { name: /Bob Reader/ }).click();
    await expect(
      page.getByRole('row', { name: /Bob Reader.*Can view/ }),
    ).toBeVisible();
    await page.getByRole('button', { name: 'Save' }).click();

    // Now Bob sees it again, and finds it.
    await bob.goto('/pages');
    await tree(bob).getByRole('link', { name: title }).click();
    await expect(bob.getByText(body)).toBeVisible();
    await search(bob, uniqueWord);
    await expect(bob.getByRole('link', { name: title })).toBeVisible();
    await bobContext.close();
  });

  test('see an entity page on its entity', async ({ page }) => {
    await signInAs(
      page,
      'Alice Owner',
      '/catalog/default/component/status-page',
    );

    await page
      .getByRole('navigation', { name: 'Content navigation' })
      .getByRole('link', { name: 'Pages' })
      .click();
    await expect(
      page.getByRole('link', { name: 'Status page runbook' }),
    ).toBeVisible();
    // Alice's group owns the entity, so she may add pages to it.
    await expect(page.getByRole('button', { name: 'New page' })).toBeVisible();
  });
});
