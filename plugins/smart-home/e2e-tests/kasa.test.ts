import { APIRequestContext, expect, Page, test } from '@playwright/test';

/**
 * Kasa in the smart home plugin, against packages/dev-backend, which runs fake Kasa
 * devices that speak the real protocol, and has an entity for each.
 */

const BACKEND = 'http://localhost:7024';
const DEVICE = '/catalog/default/device/example-kasa';
const PAGE = '/smart-home?vendor=Kasa';
const PLUG = `${DEVICE}-plug`;
const STRIP = `${DEVICE}-strip`;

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
async function setDevice(
  request: APIRequestContext,
  name: 'plug' | 'strip',
  data: { on?: boolean; online?: boolean; outlet?: number },
) {
  const response = await request.patch(`${BACKEND}/fixtures/kasa/${name}`, {
    data,
  });
  expect(response.ok()).toBe(true);
}

const toggle = (page: Page, name = 'On') =>
  page.getByRole('switch', { name, exact: true });
const tile = (page: Page, name: string) =>
  page.getByRole('group', { name, exact: true });

// Under the 30 seconds after which the state is refreshed anyway, so these only
// pass if signals work. Changes at the wall also have to wait for a poll.
const live = { timeout: 5_000 };
const polled = { timeout: 20_000 };

test.describe('kasa', () => {
  // The tests share the fake devices.
  test.describe.configure({ mode: 'serial' });

  test('an admin switches one outlet of a strip, and others see it', async ({
    page,
    browser,
    request,
  }) => {
    // Starts from a known state, also when a test is run again.
    await setDevice(request, 'strip', { on: false, outlet: 1 });
    await setDevice(request, 'strip', { on: false, outlet: 2 });
    const other = await (await browser.newContext()).newPage();
    await signInTo(page, 'Ada Admin', STRIP);
    await signInTo(other, 'Bob Reader', STRIP);
    await expect(toggle(page, 'Monitor')).toBeEnabled();
    await expect(toggle(page, 'Monitor')).not.toBeChecked(polled);
    await expect(toggle(other, 'Monitor')).toBeDisabled();
    await expect(other.getByText('but not control it')).toBeVisible();

    await toggle(page, 'Monitor').focus();
    await page.keyboard.press('Space');
    await expect(toggle(other, 'Monitor')).toBeChecked(live);
    await expect(toggle(other, 'Desk lamp')).not.toBeChecked();

    // And back at the strip itself.
    await setDevice(request, 'strip', { on: false, outlet: 1 });
    await expect(toggle(page, 'Monitor')).not.toBeChecked(polled);
  });

  test('nobody can switch a protected outlet', async ({ page, request }) => {
    await signInTo(page, 'Ada Admin', STRIP);
    await expect(toggle(page, 'Monitor')).toBeEnabled();
    await expect(toggle(page, 'Freezer')).toBeDisabled();
    await expect(page.getByText("can't be switched")).toBeVisible();

    const change = (data: { on: boolean; outlet?: number }) =>
      request.patch(
        `${BACKEND}/api/smart-home/devices/default/example-kasa-strip`,
        {
          data: { switch: data },
          headers: {
            Authorization:
              'Bearer mock-user-token:{"sub":"user:default/admin"}',
          },
        },
      );
    expect((await change({ on: true, outlet: 3 })).status()).toBe(403);
    expect((await change({ on: true })).status()).toBe(403);
    expect((await change({ on: false, outlet: 2 })).status()).toBe(200);
  });

  test('a device without power is offline, and not off', async ({
    page,
    request,
  }) => {
    await setDevice(request, 'plug', { on: true });
    await signInTo(page, 'Ada Admin', PLUG);
    await expect(toggle(page)).toBeChecked(polled);

    await setDevice(request, 'plug', { online: false });
    await expect(page.getByText('Offline').first()).toBeVisible(polled);
    await expect(toggle(page)).toHaveCount(0);

    // A device that was away is tried less and less often.
    await setDevice(request, 'plug', { online: true });
    await expect(toggle(page)).toBeChecked();
  });

  test('the page has all devices, in sync between browsers', async ({
    page,
    browser,
    request,
  }) => {
    await setDevice(request, 'plug', { on: false });
    const phone = await (
      await browser.newContext({ viewport: { width: 375, height: 700 } })
    ).newPage();
    await signInTo(page, 'Ada Admin', PAGE);
    await signInTo(phone, 'Bob Reader', PAGE);
    const slider = (p: Page) => tile(p, 'Dining room').getByRole('slider');
    await expect(slider(page)).toBeEnabled();
    await expect(slider(phone)).toBeDisabled();
    for (const [key, value] of [
      ['End', '100'],
      ['Home', '1'],
    ]) {
      await slider(page).focus();
      await page.keyboard.press(key);
      await expect(slider(phone)).toHaveValue(value, live);
    }

    // Nothing is cut off on a phone.
    const overflow = await phone.evaluate(
      () => document.documentElement.scrollWidth - window.innerWidth,
    );
    expect(overflow).toBeLessThanOrEqual(0);

    await page.getByRole('link', { name: 'Desk strip' }).click();
    await expect(page).toHaveURL(/device\/example-kasa-strip/);
  });

  test('an outlet is switched on the floor plan', async ({ page, request }) => {
    await setDevice(request, 'strip', { on: false, outlet: 1 });
    await signInTo(
      page,
      'Ada Admin',
      '/catalog/default/place/example-house/plan?view=2d&vendor=Kasa',
    );
    await page
      .getByRole('link', { name: /^Desk strip, in / })
      .first()
      .click();
    const overlay = page.getByRole('dialog', { name: 'Desk strip' });
    await expect(toggle(page, 'Monitor')).toBeEnabled();
    await expect(toggle(page, 'Monitor')).not.toBeChecked(polled);
    await toggle(page, 'Monitor').focus();
    await page.keyboard.press('Space');
    await expect(toggle(page, 'Monitor')).toBeChecked();
    await overlay.getByRole('link', { name: 'Open page' }).click();
    await expect(page).toHaveURL(/device\/example-kasa-strip/);
    await setDevice(request, 'strip', { on: false, outlet: 1 });
  });

  test('a template switches the devices that were picked', async ({
    page,
    request,
  }) => {
    await setDevice(request, 'plug', { on: false });
    // Another vendor has a coffee machine too, so this one is picked by its ref.
    const formData = JSON.stringify({
      targets: ['device:default/example-kasa-plug'],
      on: true,
    });
    await signInTo(
      page,
      'Ada Admin',
      `/create/templates/default/set-switches?formData=${encodeURIComponent(
        formData,
      )}`,
    );
    await page.getByRole('combobox').first().click();
    await page.getByRole('option', { name: 'Porch light' }).click();
    await page.keyboard.press('Escape');
    await page.getByRole('button', { name: 'Review' }).click();
    await page.getByRole('button', { name: 'Create' }).last().click();
    await expect(page.getByText('Coffee machine is on')).toBeVisible();
    await expect(page.getByText('Porch light is on')).toBeVisible();

    await page.goto(PLUG);
    await expect(toggle(page)).toBeChecked();
  });

  for (const [who, why, target] of [
    ['Bob Reader', 'a user who may not switch devices', 'example-kasa-plug'],
    ['Ada Admin', 'a protected device', 'example-kasa-strip'],
  ]) {
    test(`a template fails for ${why}`, async ({ page }) => {
      const formData = JSON.stringify({
        targets: [`device:default/${target}`],
        on: false,
      });
      await signInTo(
        page,
        who,
        `/create/templates/default/set-switches?formData=${encodeURIComponent(
          formData,
        )}`,
      );
      await page.getByRole('button', { name: 'Review' }).click();
      await page.getByRole('button', { name: 'Create' }).last().click();
      await expect(page.getByText(/403 Forbidden/).first()).toBeVisible();
    });
  }
});
