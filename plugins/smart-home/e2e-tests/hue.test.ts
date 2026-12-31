import { APIRequestContext, expect, Page, test } from '@playwright/test';

/**
 * Philips Hue in the smart home plugin, against the fake bridge of packages/dev-backend:
 * lights, a room, a plug and a switch, templates and an MCP client.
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

const pageOf = (name: string) => `/catalog/default/device/${name}`;
const LAMP = pageOf('hue-light-000000000002');
const PLUG = pageOf('hue-light-000000000004');
const ROOM = pageOf('hue-room-000000000001');

const power = (page: Page) => page.getByRole('switch', { name: 'On' });
const brightness = (page: Page) =>
  page.getByRole('slider', { name: 'Brightness' });
const tile = (page: Page, name: string) =>
  page.getByRole('group', { name, exact: true });

/** Sets devices like an MCP client of the admin would. */
async function setState(
  request: APIRequestContext,
  targets: string[],
  change: object,
) {
  const response = await request.post(`${BACKEND}/api/mcp-actions/v1`, {
    headers: {
      Authorization: `Bearer mock-user-token:${JSON.stringify({
        sub: 'user:default/admin',
      })}`,
      Accept: 'application/json, text/event-stream',
    },
    data: {
      jsonrpc: '2.0',
      id: 1,
      method: 'tools/call',
      params: {
        name: 'smart-home.set-state',
        arguments: { targets, ...change },
      },
    },
  });
  return response.text();
}

// Under the 30 seconds after which the state is refreshed anyway, so these only
// pass if signals work.
const live = { timeout: 5_000 };

test.describe('hue', () => {
  // The tests share one fake bridge.
  test.describe.configure({ mode: 'serial' });

  test('an admin switches, dims and recolors a light, and others see it', async ({
    page,
    browser,
  }) => {
    const other = await (await browser.newContext()).newPage();
    await signInTo(page, 'Ada Admin', LAMP);
    await signInTo(other, 'Bob Reader', LAMP);
    await expect(brightness(page)).toBeEnabled();
    await expect(brightness(other)).toBeDisabled();
    await expect(other.getByText('but not control it')).toBeVisible();

    // Starts from a known state, also when a test is run again.
    await brightness(page).focus();
    await page.keyboard.press('End');
    await expect(brightness(other)).toHaveValue('100', live);
    await expect(power(other)).toBeChecked(live);

    await page.keyboard.press('Home');
    await expect(brightness(other)).toHaveValue('1', live);

    await page.getByLabel('Color').fill('#0000ff');
    await expect(other.getByLabel('Color')).toHaveValue(/ff$/, live);

    await power(page).focus();
    await page.keyboard.press('Space');
    await expect(power(other)).not.toBeChecked(live);
    await expect(power(page)).not.toBeChecked();
  });

  test('a room is controlled as one, and says that its lights may differ', async ({
    page,
    browser,
  }) => {
    const lamp = await (await browser.newContext()).newPage();
    await signInTo(page, 'Ada Admin', ROOM);
    await signInTo(lamp, 'Bob Reader', LAMP);
    await expect(brightness(lamp)).toBeVisible();
    await expect(brightness(page)).toBeEnabled();
    await expect(page.getByText(/Lights may differ/)).toBeVisible();
    for (const [key, value] of [
      ['End', '100'],
      ['Home', '1'],
    ]) {
      await brightness(page).focus();
      await page.keyboard.press(key);
      await expect(brightness(lamp)).toHaveValue(value, live);
      await expect(brightness(page)).toHaveValue(value, live);
    }
  });

  test('a plug has a switch and no brightness', async ({ page }) => {
    await signInTo(page, 'Ada Admin', PLUG);
    await expect(power(page)).toBeEnabled();
    await expect(brightness(page)).toHaveCount(0);
    const wasOn = await power(page).isChecked();
    await power(page).focus();
    await page.keyboard.press('Space');
    await expect(power(page)).toBeChecked({ checked: !wasOn });
    await page.reload();
    await expect(power(page)).toBeChecked({ checked: !wasOn });
  });

  test('a light without power, and a switch, cannot be controlled', async ({
    page,
  }) => {
    await signInTo(page, 'Ada Admin', pageOf('hue-light-000000000005'));
    await expect(page.getByText('Offline').first()).toBeVisible();
    await expect(power(page)).toBeDisabled();

    await page.goto(pageOf('hue-accessory-000000000006'));
    await expect(page.getByText('Office switch').first()).toBeVisible();
    await expect(page.getByText('home/de000000').first()).toBeVisible();
    await expect(power(page)).toHaveCount(0);
  });

  test('the page has all of the bridge, in sync between browsers', async ({
    page,
    browser,
  }) => {
    const phone = await (
      await browser.newContext({ viewport: { width: 375, height: 700 } })
    ).newPage();
    const path = '/smart-home?vendor=Philips+Hue';
    await signInTo(page, 'Ada Admin', path);
    await signInTo(phone, 'Bob Reader', path);
    const office = page.getByRole('region', { name: 'Office', exact: true });
    for (const name of ['Desk lamp', 'Ceiling light', 'Office switch']) {
      await expect(
        office.getByRole('group', { name, exact: true }),
      ).toBeVisible();
    }
    const groups = page.getByRole('region', { name: 'Groups and bridges' });
    for (const name of ['Office', 'Downstairs', 'Hue Bridge']) {
      await expect(
        groups.getByRole('group', { name, exact: true }),
      ).toBeVisible();
    }

    const slider = (p: Page) => tile(p, 'Desk lamp').getByRole('slider');
    await expect(slider(page)).toBeEnabled();
    await expect(slider(phone)).toBeDisabled();
    await slider(page).focus();
    await page.keyboard.press('End');
    await expect(slider(phone)).toHaveValue('100', live);
    // The whole room. The bridge tells about it a moment after its lights.
    const room = groups
      .getByRole('group', { name: 'Office', exact: true })
      .getByRole('switch');
    await expect(room).toBeChecked(live);
    await room.focus();
    await page.keyboard.press('Space');
    for (const each of [page, phone]) {
      await expect(tile(each, 'Desk lamp').getByRole('switch')).not.toBeChecked(
        live,
      );
    }

    // Nothing is cut off on a phone.
    const overflow = await phone.evaluate(
      () => document.documentElement.scrollWidth - window.innerWidth,
    );
    expect(overflow).toBeLessThanOrEqual(0);
  });

  test('one call sets a Hue and a Govee light, and says that a plug is none', async ({
    page,
    request,
  }) => {
    const lights = [
      'device:default/hue-light-000000000002',
      'device:default/govee-light-aabbccddeeff0002',
    ];
    const text = await setState(request, lights, { light: { brightness: 30 } });
    expect(text).toContain('Desk lamp');
    expect(text).toContain('Reading lamp');
    expect(text.match(/\\*"brightness\\*":\s*30/g)?.length).toBeGreaterThan(1);

    // The others are still set, and the error says so.
    const partly = await setState(
      request,
      [...lights, 'device:default/hue-light-000000000004'],
      { light: { brightness: 70 } },
    );
    expect(partly).toContain('has no light to control');
    expect(partly).toContain('These did work');

    await signInTo(page, 'Ada Admin', LAMP);
    await expect(brightness(page)).toHaveValue('70');
  });

  test('a template sets the lights that were picked', async ({ page }) => {
    await signInTo(page, 'Ada Admin', '/create/templates/default/set-lights');
    await page.getByRole('combobox').first().click();
    // Only what is a light is offered.
    await expect(
      page.getByRole('option', { name: 'Downstairs' }),
    ).toBeVisible();
    await expect(
      page.getByRole('option', { name: 'Office switch' }),
    ).toHaveCount(0);
    await expect(
      page.getByRole('option', { name: 'Coffee machine' }),
    ).toHaveCount(0);
    await page.getByRole('option', { name: 'Desk lamp' }).click();
    await page.keyboard.press('Escape');
    await page.getByLabel('Brightness').fill('35');
    await page.getByRole('button', { name: 'Review' }).click();
    await page.getByRole('button', { name: 'Create' }).last().click();
    await expect(page.getByText('Desk lamp is on')).toBeVisible();

    await page.goto(LAMP);
    await expect(brightness(page)).toHaveValue('35');
    await expect(power(page)).toBeChecked();
  });

  test('a light signals the result of a template', async ({
    page,
    browser,
  }) => {
    const lamp = await (await browser.newContext()).newPage();
    await signInTo(lamp, 'Bob Reader', LAMP);
    const run = async (component: string) => {
      const formData = JSON.stringify({
        component,
        light: 'device:default/hue-light-000000000002',
      });
      await page.goto(
        `/create/templates/default/signal-with-light?formData=${encodeURIComponent(
          formData,
        )}`,
      );
      const signIn = page.getByRole('button', { name: 'Sign in as Ada Admin' });
      const review = page.getByRole('button', { name: 'Review' });
      await expect(signIn.or(review)).toBeVisible();
      if (await signIn.isVisible()) {
        await signIn.click();
      }
      await review.click();
      await page.getByRole('button', { name: 'Create' }).last().click();
    };
    const color = lamp.getByLabel('Color');

    await run('component:default/not-in-the-catalog');
    // Strongly red, whatever the closest color is that the light can show.
    await expect(color).toHaveValue(/^#ff[0-4]/);
    await run('component:default/status-page');
    await expect(page.getByText('Desk lamp is green')).toBeVisible();
    await expect(color).toHaveValue(/^#[0-9a-f]{2}ff/);
  });
});
