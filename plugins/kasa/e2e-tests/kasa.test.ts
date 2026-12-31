import { APIRequestContext, expect, Page, test } from '@playwright/test';

/**
 * The kasa plugin against its dev app and packages/dev-backend, which runs fake
 * Kasa devices that speak the real protocol, and has an entity for each.
 */

const BACKEND = 'http://localhost:7022';
const DEVICE = '/catalog/default/resource/example-kasa';
const PLUG = `${DEVICE}-plug`;
const STRIP = `${DEVICE}-strip`;
const DIMMER = `${DEVICE}-dimmer`;

/** Signs in through the dev app's user picker, in this page's own tab. */
async function signInTo(page: Page, name: string, path: string) {
  await page.goto(path);
  await page.getByRole('button', { name: `Sign in as ${name}` }).click();
}

/** Changes a fake device, as if at the wall. */
async function setDevice(
  request: APIRequestContext,
  name: 'plug' | 'strip' | 'dimmer',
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

    const change = (data: object) =>
      request.patch(
        `${BACKEND}/api/kasa/devices/resource/default/example-kasa-strip`,
        {
          data,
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
    await expect(page.getByText('It was then: on')).toBeVisible(polled);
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
    await signInTo(page, 'Ada Admin', '/kasa');
    await signInTo(phone, 'Bob Reader', '/kasa');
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

    await page.getByRole('radio', { name: /^On/ }).click();
    await expect(tile(page, 'Dining room')).toBeVisible();
    await expect(tile(page, 'Coffee machine')).toHaveCount(0, polled);
    await page.getByRole('radio', { name: /^All/ }).click();

    // Finds the strip by one of its outlets.
    await page.getByRole('searchbox').fill('freezer');
    await expect(tile(page, 'Coffee machine')).toHaveCount(0);
    await page.getByRole('link', { name: 'Desk strip' }).click();
    await expect(page).toHaveURL(/resource\/example-kasa-strip/);
  });

  test('a floor plan shows what is on', async ({ page, request }) => {
    await setDevice(request, 'strip', { on: false, outlet: 1 });
    await setDevice(request, 'strip', { on: false, outlet: 2 });
    await signInTo(
      page,
      'Bob Reader',
      '/catalog/default/place/example-house/plan?view=2d&layer=kasa/devices',
    );
    const says = (text: string) =>
      page.getByText(text, { exact: true }).filter({ visible: true }).first();
    await expect(says('0 of 3 Kasa devices on')).toBeVisible();
    await setDevice(request, 'strip', { on: true, outlet: 2 });
    await expect(says('1 of 3 Kasa devices on')).toBeVisible(polled);
  });

  test('an outlet is switched on the floor plan, which shows it', async ({
    page,
    request,
  }) => {
    await setDevice(request, 'strip', { on: false, outlet: 1 });
    await setDevice(request, 'strip', { on: false, outlet: 2 });
    await signInTo(
      page,
      'Ada Admin',
      '/catalog/default/place/example-house/plan?view=2d&layer=kasa/devices',
    );
    const strip = page
      .getByRole('group', { name: /^Example house, / })
      .getByRole('link', { name: /^Desk strip, in / })
      .first();
    await expect(strip).toHaveAccessibleName(/0 of 3 outlets on/, polled);
    await strip.click();
    const overlay = page.getByRole('dialog', { name: 'Desk strip' });
    await expect(toggle(page, 'Monitor')).toBeEnabled();
    await toggle(page, 'Monitor').focus();
    await page.keyboard.press('Space');
    await expect(toggle(page, 'Monitor')).toBeChecked();
    await expect(strip).toHaveAccessibleName(/1 of 3 outlets on/, live);
    await expect(overlay).toBeVisible();
    await overlay.getByRole('link', { name: 'Open page' }).click();
    await expect(page).toHaveURL(/resource\/example-kasa-strip/);
    await setDevice(request, 'strip', { on: false, outlet: 1 });
  });

  test('a template switches the devices that were picked', async ({
    page,
    request,
  }) => {
    await setDevice(request, 'plug', { on: false });
    await setDevice(request, 'dimmer', { on: false });
    await signInTo(
      page,
      'Ada Admin',
      '/create/templates/default/switch-kasa-devices',
    );
    const pick = async (name: string) => {
      await page.getByRole('combobox').first().click();
      await page.getByRole('option', { name }).click();
      await page.keyboard.press('Escape');
    };
    await pick('Coffee machine');
    await pick('Dining room');
    await page.getByRole('button', { name: 'Review' }).click();
    await page.getByRole('button', { name: 'Create' }).last().click();
    await expect(page.getByText('Coffee machine is on')).toBeVisible();
    await expect(page.getByText('Dining room is on')).toBeVisible();

    for (const device of [PLUG, DIMMER]) {
      await page.goto(device);
      await expect(toggle(page)).toBeChecked();
    }
  });

  for (const [who, why, target] of [
    ['Bob Reader', 'a user who may not switch devices', 'example-kasa-plug'],
    ['Ada Admin', 'a protected device', 'example-kasa-strip'],
  ]) {
    test(`a template fails for ${why}`, async ({ page }) => {
      const formData = JSON.stringify({
        targets: [`resource:default/${target}`],
        on: false,
      });
      await signInTo(
        page,
        who,
        `/create/templates/default/switch-kasa-devices?formData=${encodeURIComponent(
          formData,
        )}`,
      );
      await page.getByRole('button', { name: 'Review' }).click();
      await page.getByRole('button', { name: 'Create' }).last().click();
      await expect(page.getByText(/403 Forbidden/).first()).toBeVisible();
    });
  }
});
