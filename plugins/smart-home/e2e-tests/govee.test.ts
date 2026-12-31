import { expect, Page, test } from '@playwright/test';

/**
 * Govee lights in the smart home plugin, against the fake account of packages/dev-backend:
 * the page, entity pages, a floor plan, a template and an MCP client.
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

const TV = '/catalog/default/device/govee-light-aabbccddeeff0001';
const HALLWAY = '/catalog/default/device/govee-light-aabbccddeeff0003';
const GARDEN = '/catalog/default/device/govee-light-aabbccddeeff0004';

const power = (page: Page) => page.getByRole('switch', { name: 'On' });
const brightness = (page: Page) =>
  page.getByRole('slider', { name: 'Brightness' });

// Under the 30 seconds after which the state is refreshed anyway, so these only
// pass if signals work.
const live = { timeout: 5_000 };

test.describe('govee', () => {
  // The tests share one fake account.
  test.describe.configure({ mode: 'serial' });

  test('an admin switches, dims and recolors a light, and others see it', async ({
    page,
    browser,
  }) => {
    const other = await (await browser.newContext()).newPage();
    await signInTo(page, 'Ada Admin', TV);
    await signInTo(other, 'Bob Reader', TV);
    await expect(brightness(page)).toBeEnabled();
    await expect(brightness(other)).toBeDisabled();
    await expect(page.getByText('CC:DD:EE:FF:00:01').first()).toBeVisible();

    // Starts from a known state, also when a test is run again.
    await brightness(page).focus();
    await page.keyboard.press('End');
    await expect(brightness(other)).toHaveValue('100', live);
    await expect(power(other)).toBeChecked(live);

    await page.keyboard.press('Home');
    await expect(brightness(other)).toHaveValue('1', live);

    await page.getByLabel('Color').fill('#0000ff');
    await expect(other.getByLabel('Color')).toHaveValue('#0000ff', live);

    await power(page).focus();
    await page.keyboard.press('Space');
    await expect(power(other)).not.toBeChecked(live);
    await expect(power(page)).not.toBeChecked();
  });

  test('a light without power cannot be controlled', async ({ page }) => {
    await signInTo(page, 'Ada Admin', GARDEN);
    await expect(brightness(page)).toBeVisible();
    await expect(power(page)).toBeDisabled();
  });

  test('the page has all lights of the account', async ({ page }) => {
    await signInTo(page, 'Ada Admin', '/smart-home?vendor=Govee');
    for (const name of [
      'TV backlight',
      'Reading lamp',
      'Hallway',
      'Garden lights',
    ]) {
      await expect(
        page.getByRole('group', { name, exact: true }),
      ).toBeVisible();
    }
    await expect(page.getByRole('switch', { name: 'On' })).toHaveCount(4);
    await expect(
      page
        .getByRole('region', { name: 'Living room' })
        .getByRole('group', { name: 'TV backlight', exact: true }),
    ).toBeVisible();
    await page.getByRole('link', { name: 'Reading lamp' }).click();
    await expect(page).toHaveURL(/device\/govee-light-aabbccddeeff0002/);
  });

  test('a light can be used on the floor plan', async ({ page }) => {
    await signInTo(
      page,
      'Ada Admin',
      '/catalog/default/place/example-house/plan?vendor=Govee&view=2d',
    );
    await page
      .getByRole('link', { name: 'TV backlight, in Living room' })
      .first()
      .click();
    const overlay = page.getByRole('dialog', { name: 'TV backlight' });
    const toggle = overlay.getByRole('switch', { name: 'On' });
    await expect(toggle).toBeEnabled();
    const wasOn = await toggle.isChecked();
    await toggle.focus();
    await page.keyboard.press('Space');
    await expect(toggle).toBeChecked({ checked: !wasOn });
  });

  test('a template sets the lights that were picked', async ({ page }) => {
    await signInTo(page, 'Ada Admin', '/create/templates/default/set-lights');
    const pick = async (name: string) => {
      await page.getByRole('combobox').first().click();
      await page.getByRole('option', { name }).click();
      await page.keyboard.press('Escape');
    };
    await pick('TV backlight');
    await pick('Hallway');
    await page.getByLabel('Brightness').fill('35');
    await page.getByRole('button', { name: 'Review' }).click();
    await page.getByRole('button', { name: 'Create' }).last().click();
    await expect(page.getByText('TV backlight is on')).toBeVisible();
    await expect(page.getByText('Hallway is on')).toBeVisible();

    for (const light of [TV, HALLWAY]) {
      await page.goto(light);
      await expect(brightness(page)).toHaveValue('35');
      await expect(power(page)).toBeChecked();
    }
  });

  test('a template fails for a user who may not control lights', async ({
    page,
  }) => {
    await signInTo(
      page,
      'Bob Reader',
      `/create/templates/default/set-lights?formData=${encodeURIComponent(
        JSON.stringify({
          targets: ['device:default/govee-light-aabbccddeeff0003'],
          on: false,
        }),
      )}`,
    );
    await page.getByRole('button', { name: 'Review' }).click();
    await page.getByRole('button', { name: 'Create' }).last().click();
    await expect(page.getByText(/403 Forbidden/).first()).toBeVisible();

    await page.goto(HALLWAY);
    await expect(power(page)).toBeChecked();
  });

  test('an MCP client sets a light together with one of another vendor', async ({
    request,
  }) => {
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
          arguments: {
            targets: [
              'device:default/govee-light-aabbccddeeff0002',
              'device:default/example-lamp',
            ],
            light: { brightness: 25 },
          },
        },
      },
    });
    const text = await response.text();
    expect(text).toContain('Reading lamp');
    expect(text).toContain('Floor lamp');
    expect(text.match(/\\*"brightness\\*":\s*25/g)?.length).toBeGreaterThan(1);
  });
});
