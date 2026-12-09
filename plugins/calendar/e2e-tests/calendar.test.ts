import { expect, Page, test } from '@playwright/test';

/**
 * The calendar against its dev app and packages/dev-backend, which has
 * example events, catalog entities and these users:
 *
 * - Ada Admin is a calendar admin, so she may create, change and delete
 *   events;
 * - Bob Reader is in no group, so he may only see them.
 *
 * The created event's title is new on each run, so the tests can rerun
 * against a backend that is still running.
 */

const id = Math.random().toString(36).slice(2, 7);
const title = `Hack day ${id}`;
const renamed = `Hack day ${id} (rescheduled)`;

/** Signs in through the dev app's user picker, in this page's own tab. */
async function signInAs(page: Page, name: string, path: string) {
  await page.goto(path);
  await page.getByRole('button', { name: `Sign in as ${name}` }).click();
}

test.describe.serial('calendar', () => {
  test('browse the calendar views', async ({ page }) => {
    await signInAs(page, 'Bob Reader', '/calendar?view=agenda');

    // The agenda lists the next 30 days, with the example events.
    const release = page.getByRole('button', {
      name: 'Payments API 2.0 release',
    });
    await expect(release).toBeVisible();
    await expect(
      page.getByRole('button', { name: 'Incident response training' }),
    ).toBeVisible();

    // The category filter keeps only holidays.
    await page.getByRole('button', { name: 'Category' }).click();
    await page.getByRole('option', { name: 'Holiday' }).click();
    await expect(page).toHaveURL(/category=holiday/);
    await expect(
      page.getByRole('button', { name: 'Office closed for the move' }),
    ).toBeVisible();
    await expect(release).toBeHidden();

    // The month view is a grid of days.
    await page.goto('/calendar?view=month');
    await expect(page.getByRole('grid')).toBeVisible();
    await page.getByRole('radio', { name: 'Week' }).click();
    await expect(page).toHaveURL(/view=week/);
  });

  test('see event details, without changing them, as a reader', async ({
    page,
  }) => {
    await signInAs(page, 'Bob Reader', '/calendar?view=agenda');

    await expect(
      page.getByRole('button', { name: 'Payments API 2.0 release' }),
    ).toBeVisible();
    // Bob may not create events.
    await expect(page.getByRole('button', { name: 'New event' })).toBeHidden();

    await page
      .getByRole('button', { name: 'Payments API 2.0 release' })
      .click();
    const details = page.getByRole('dialog');
    await expect(
      details.getByRole('heading', { name: 'Payments API 2.0 release' }),
    ).toBeVisible();
    await expect(details.getByText('Release', { exact: true })).toBeVisible();
    await expect(details.getByText(/Deploys are frozen/)).toBeVisible();
    // Nor change or delete them.
    await expect(details.getByRole('button', { name: 'Edit' })).toBeHidden();
    await expect(
      details.getByRole('button', { name: 'Delete event' }),
    ).toBeHidden();
  });

  test('create, edit and delete an event as an admin', async ({ page }) => {
    await signInAs(page, 'Ada Admin', '/calendar?view=agenda');

    // A new event starts today, which the agenda shows.
    await page.getByRole('button', { name: 'New event' }).click();
    const editor = page.getByRole('dialog');
    await expect(
      editor.getByRole('heading', { name: 'New event' }),
    ).toBeVisible();
    await editor.getByRole('textbox', { name: 'Title' }).fill(title);
    await editor
      .getByRole('textbox', { name: 'Description' })
      .fill('A day to build **anything**.');
    await editor
      .getByRole('textbox', { name: 'Location' })
      .fill('Main auditorium');
    await editor.getByRole('button', { name: 'Create event' }).click();
    await expect(editor).toBeHidden();

    await page.getByRole('button', { name: title, exact: true }).click();
    const details = page.getByRole('dialog');
    await expect(details.getByRole('heading', { name: title })).toBeVisible();
    await expect(details.getByText('Main auditorium')).toBeVisible();

    // Rename it.
    await details.getByRole('button', { name: 'Edit', exact: true }).click();
    await expect(
      page.getByRole('dialog').getByRole('heading', { name: 'Edit event' }),
    ).toBeVisible();
    await page.getByRole('textbox', { name: 'Title' }).fill(renamed);
    await page.getByRole('button', { name: 'Save' }).click();
    await expect(
      page.getByRole('button', { name: renamed, exact: true }),
    ).toBeVisible();
    await expect(
      page.getByRole('button', { name: title, exact: true }),
    ).toBeHidden();

    // And delete it.
    await page.getByRole('button', { name: renamed, exact: true }).click();
    await page.getByRole('button', { name: 'Delete event' }).click();
    await page.getByRole('button', { name: 'Delete', exact: true }).click();
    await expect(page.getByRole('dialog')).toBeHidden();
    await expect(
      page.getByRole('button', { name: renamed, exact: true }),
    ).toBeHidden();
  });

  test('the home page widgets show upcoming events', async ({ page }) => {
    await signInAs(page, 'Bob Reader', '/home');

    // The home page's own widget titles are not headings.
    await expect(
      page.getByText('Upcoming events', { exact: true }),
    ).toBeVisible();
    await expect(
      page.getByRole('link', { name: 'Payments API 2.0 release' }),
    ).toBeVisible();
    // The month widget, which can page through the months.
    await expect(
      page.getByRole('button', { name: 'Next month' }),
    ).toBeVisible();
  });

  test('entity pages show the events about the entity', async ({ page }) => {
    await signInAs(
      page,
      'Bob Reader',
      '/catalog/default/component/payments-api',
    );

    await expect(
      page.getByRole('heading', { name: 'Upcoming events' }),
    ).toBeVisible();
    await expect(
      page.getByRole('link', { name: /Payments API 2.0 release/ }),
    ).toBeVisible();
    // Events about other entities are left out.
    await expect(
      page.getByRole('link', { name: /Incident response training/ }),
    ).toBeHidden();
  });
});
