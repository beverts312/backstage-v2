import { expect, Page, test } from '@playwright/test';

/**
 * The hue plugin against its dev app and packages/dev-backend, which has a
 * fake bridge and an entity for each thing on it.
 */

/** Signs in through the dev app's user picker, in this page's own tab. */
async function signInAs(page: Page, name: string, entity: string) {
  await page.goto(`/catalog/default/resource/${entity}`);
  await page.getByRole('button', { name: `Sign in as ${name}` }).click();
}

const power = (page: Page) => page.getByRole('switch', { name: 'On' });
const brightness = (page: Page) =>
  page.getByRole('slider', { name: 'Brightness' });

// Well under the 30 seconds after which the state is refreshed anyway, so this
// only passes if signals work.
const live = { timeout: 5_000 };

test.describe('hue', () => {
  // The tests share one fake bridge.
  test.describe.configure({ mode: 'serial' });

  test('an admin switches, dims and recolors a light, and others see it', async ({
    page,
    browser,
  }) => {
    const other = await (await browser.newContext()).newPage();
    await signInAs(page, 'Ada Admin', 'hue-light-000000000002');
    await signInAs(other, 'Bob Reader', 'hue-light-000000000002');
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

  test('a room controls its lights', async ({ page, browser }) => {
    const lamp = await (await browser.newContext()).newPage();
    await signInAs(page, 'Ada Admin', 'hue-room-000000000001');
    await signInAs(lamp, 'Bob Reader', 'hue-light-000000000002');
    await expect(brightness(lamp)).toBeVisible();
    await expect(brightness(page)).toBeEnabled();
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

  test('a light without power cannot be controlled', async ({ page }) => {
    await signInAs(page, 'Ada Admin', 'hue-light-000000000005');
    await expect(page.getByText('Not reachable')).toBeVisible();
    await expect(power(page)).toBeDisabled();
  });

  test('a switch has no controls', async ({ page }) => {
    await signInAs(page, 'Ada Admin', 'hue-accessory-000000000006');
    await expect(page.getByText('Office switch').first()).toBeVisible();
    await expect(page.getByText('hue-accessory').first()).toBeVisible();
    await expect(power(page)).toHaveCount(0);
  });
});
