import { APIRequestContext, expect, Page, test } from '@playwright/test';

/**
 * The smart home plugin against its dev app and packages/dev-backend, which has fake
 * devices of two made-up vendors, with every capability.
 */

const BACKEND = 'http://localhost:7024';

/** Signs in through the dev app's user picker, in this page's own tab. */
async function signInTo(page: Page, name: string, path: string) {
  await page.addInitScript(() => {
    // The dev server covers the page for this harmless notice of the browser.
    window.addEventListener(
      'error',
      event => {
        if (event.message.startsWith('ResizeObserver loop')) {
          event.stopImmediatePropagation();
        }
      },
      true,
    );
  });
  await page.goto(path);
  await page.getByRole('button', { name: `Sign in as ${name}` }).click();
}

/** Changes a fake device, as if at the wall. */
async function setDevice(request: APIRequestContext, id: string, data: object) {
  const response = await request.patch(
    `${BACKEND}/fixtures/smart-home/example/${id}`,
    { data },
  );
  expect(response.ok()).toBe(true);
}

const tile = (page: Page, name: string) =>
  page.getByRole('group', { name, exact: true });
const lampSwitch = (page: Page) =>
  tile(page, 'Floor lamp').getByRole('switch', { name: 'On' });

// Under the 30 seconds after which the state is refreshed anyway, so these only
// pass if signals work.
const live = { timeout: 5_000 };

test.describe('smart home', () => {
  // The tests share the fake devices.
  test.describe.configure({ mode: 'serial' });

  test.beforeEach(async ({ request }) => {
    await setDevice(request, 'lamp', { reachable: true });
    await setDevice(request, 'lamp', { light: { on: true } });
  });

  test('the page has all devices, also without a state', async ({ page }) => {
    await signInTo(page, 'Ada Admin', '/smart-home');
    const den = page.getByRole('region', { name: 'Den' });
    for (const name of ['Floor lamp', 'Media strip', 'Den thermostat']) {
      await expect(den.getByRole('group', { name, exact: true })).toBeVisible();
    }
    await expect(
      page
        .getByRole('region', { name: 'No room' })
        .getByRole('group', { name: 'String lights', exact: true }),
    ).toBeVisible();
    await expect(
      page.getByText("Some devices of Sample can't be reached"),
    ).toBeVisible();
    await expect(tile(page, 'Heater plug').getByText('Offline')).toBeVisible();
    await expect(
      tile(page, 'Media strip').getByRole('switch', { name: 'Router' }),
    ).toBeDisabled();
  });

  test('filters are in the URL, and follow the state', async ({
    page,
    request,
  }) => {
    await signInTo(page, 'Ada Admin', '/smart-home');
    await expect(tile(page, 'Floor lamp')).toBeVisible();
    await page.getByRole('button', { name: /Vendor$/ }).click();
    await page.getByRole('option', { name: 'Example' }).click();
    await page.keyboard.press('Escape');
    await expect(page).toHaveURL(/vendor=Example/);
    await expect(tile(page, 'Heater plug')).toHaveCount(0);

    await page.goto('/smart-home?groupBy=type&vendor=Example&state=On');
    await expect(
      page.getByRole('region', { name: 'Light', exact: true }),
    ).toBeVisible();
    await expect(tile(page, 'Cabin doorbell')).toHaveCount(0);
    await setDevice(request, 'lamp', { light: { on: false } });
    await expect(tile(page, 'Floor lamp')).toHaveCount(0, live);
  });

  test('a change shows for others, who may only look', async ({
    page,
    browser,
  }) => {
    const phone = await (
      await browser.newContext({ viewport: { width: 375, height: 700 } })
    ).newPage();
    await signInTo(page, 'Ada Admin', '/smart-home');
    await signInTo(phone, 'Bob Reader', '/smart-home');
    await expect(lampSwitch(page)).toBeEnabled();
    await expect(lampSwitch(phone)).toBeDisabled();
    await expect(
      phone.getByText(
        'You can see these, but not control them: lights, switches, thermostats.',
      ),
    ).toBeVisible();
    // Who isn't a reader doesn't learn who was at the door.
    await expect(
      tile(phone, 'Cabin doorbell').getByText(/not allowed/),
    ).toBeVisible();
    await expect(lampSwitch(phone)).toBeChecked();
    await lampSwitch(page).focus();
    await page.keyboard.press('Space');
    await expect(lampSwitch(phone)).not.toBeChecked(live);

    // Nothing is cut off on a phone.
    const overflow = await phone.evaluate(
      () => document.documentElement.scrollWidth - window.innerWidth,
    );
    expect(overflow).toBeLessThanOrEqual(0);
  });

  test('a device can be used on its entity page', async ({ page }) => {
    await signInTo(page, 'Ada Admin', '/smart-home');
    await page.getByRole('link', { name: 'Cabin doorbell' }).click();
    await expect(page).toHaveURL(/default\/device\/example-doorbell/);
    await expect(
      page.getByRole('group', { name: 'Readings', exact: true }),
    ).toBeVisible();
    await expect(
      page.getByRole('group', { name: 'Camera', exact: true }),
    ).toBeVisible();
  });

  test('a device can be used on the floor plan', async ({ page }) => {
    await signInTo(
      page,
      'Ada Admin',
      '/catalog/default/place/example-cabin/plan?vendor=Example',
    );
    await page
      .getByRole('link', { name: 'Floor lamp, in Den' })
      .first()
      .click();
    const overlay = page.getByRole('dialog', { name: 'Floor lamp' });
    const toggle = overlay.getByRole('switch', { name: 'On' });
    await expect(toggle).toBeChecked();
    await expect(toggle).toBeEnabled();
    await toggle.focus();
    await page.keyboard.press('Space');
    await expect(toggle).not.toBeChecked();
    await overlay.getByRole('link', { name: 'Open page' }).click();
    await expect(page).toHaveURL(/default\/device\/example-lamp/);
  });
});
