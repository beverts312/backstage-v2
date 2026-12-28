import { expect, Page, test } from '@playwright/test';

/**
 * The temporal plugin against its dev app, packages/dev-backend, and a real
 * Temporal server with the sample worker and its schedule, which has run once.
 */

const SCHEDULE = 'sample-greeting';

/** Signs in through the dev app's user picker, in this page's own tab. */
async function signInAs(page: Page, name: string, path = '/temporal') {
  await page.goto(path);
  await page.getByRole('button', { name: `Sign in as ${name}` }).click();
}

const button = (page: Page, name: string) =>
  page.getByRole('button', { name, exact: true });

/** The runs of the schedule, by what their workflow IDs start with. */
const runs = (page: Page) =>
  page.getByRole('link', { name: new RegExp(`^${SCHEDULE}-`) });

/** Presses a button on the schedule's page, and again to confirm it. */
async function confirm(page: Page, name: string, note?: string) {
  await button(page, name).click();
  const dialog = page.getByRole('dialog');
  await expect(dialog).toContainText(SCHEDULE);
  await expect(dialog).toContainText('greet');
  if (note) {
    await dialog.getByLabel(/^Note/).fill(note);
  }
  await dialog.getByRole('button', { name, exact: true }).click();
}

test.describe('temporal', () => {
  // The tests share one server.
  test.describe.configure({ mode: 'serial' });

  test('a reader browses to a run, without its input', async ({ page }) => {
    // Opens the only namespace.
    await signInAs(page, 'Alice Owner');
    await runs(page).first().click();
    await expect(page).toHaveURL(/\/temporal\/default\/workflows\/.+\/.+/);
    await expect(page.getByText('Completed')).toBeVisible();
    await expect(page.getByText('backstage-samples')).toBeVisible();
    await expect(button(page, 'Input')).toBeHidden();

    await page.goto(`/temporal/default/schedules/${SCHEDULE}`);
    await expect(runs(page).first()).toBeVisible();
    await expect(button(page, 'Run now')).toBeHidden();
    await expect(button(page, 'Pause')).toBeHidden();
  });

  test('an admin pauses and runs the schedule', async ({ page }) => {
    await signInAs(page, 'Ada Admin', '/temporal/default/schedules');
    await page.getByRole('link', { name: SCHEDULE }).click();
    await expect(button(page, 'Run now')).toBeVisible();
    // It is still paused if an earlier attempt failed.
    if (await button(page, 'Unpause').isVisible()) {
      await confirm(page, 'Unpause');
    }

    await confirm(page, 'Pause', 'For a test');
    await expect(button(page, 'Unpause')).toBeVisible();
    await expect(
      page.getByText('Paused by user:default/admin in Backstage: For a test'),
    ).toBeVisible();

    // Also works while it is paused.
    await confirm(page, 'Run now');
    const dialog = page.getByRole('dialog');
    await expect(dialog).toContainText('A run has started');
    await dialog.getByRole('link').click();
    await expect(page.getByText('Completed')).toBeVisible();
    await button(page, 'Input').click();
    await expect(page.getByText('"name": "schedule"')).toBeVisible();

    await page.goto(`/temporal/default/schedules/${SCHEDULE}`);
    await confirm(page, 'Unpause');
    await expect(button(page, 'Pause')).toBeVisible();
  });

  test('a template runs a workflow and shows its result', async ({ page }) => {
    // The template can take a moment to get into the catalog.
    await signInAs(page, 'Alice Owner', '/create');
    await expect(async () => {
      await page.goto('/create/templates/default/temporal-greet');
      await expect(page.getByLabel(/Who to greet/)).toBeVisible();
    }).toPass();
    await page.getByLabel(/Who to greet/).fill('Playwright');
    await button(page, 'Review').click();
    await button(page, 'Create').click();
    await expect(page.getByText('Hello, Playwright!')).toBeVisible();
    await expect(
      page.getByRole('link', { name: 'See the greeting in Temporal' }),
    ).toHaveAttribute(
      'href',
      /^http:\/\/localhost:8250\/namespaces\/default\/workflows\/backstage-/,
    );
  });

  test('others see nothing', async ({ page }) => {
    await signInAs(page, 'Bob Reader');
    await expect(page.getByText(/not allowed to see/)).toBeVisible();
  });
});
