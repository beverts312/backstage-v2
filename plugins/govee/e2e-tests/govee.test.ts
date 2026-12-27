import { expect, Page, test } from '@playwright/test';

/**
 * The govee plugin against its dev app and packages/dev-backend, which has a
 * fake Govee account and an entity for each of its lights.
 */

/** Signs in through the dev app's user picker, in this page's own tab. */
async function signInTo(page: Page, name: string, path: string) {
  await page.goto(path);
  await page.getByRole('button', { name: `Sign in as ${name}` }).click();
}

const TV = '/catalog/default/resource/govee-light-aabbccddeeff0001';
const HALLWAY = '/catalog/default/resource/govee-light-aabbccddeeff0003';
const GARDEN = '/catalog/default/resource/govee-light-aabbccddeeff0004';

const power = (page: Page) => page.getByRole('switch', { name: 'On' });
const brightness = (page: Page) =>
  page.getByRole('slider', { name: 'Brightness' });

// Well under the 30 seconds after which the state is refreshed anyway, so this
// only passes if signals work.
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
    await expect(other.getByText('but not control it')).toBeVisible();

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
    await expect(page.getByText('Not reachable')).toBeVisible();
    await expect(power(page)).toBeDisabled();
  });

  test('the page has all lights, in sync between browsers', async ({
    page,
    browser,
  }) => {
    const phone = await (
      await browser.newContext({ viewport: { width: 375, height: 700 } })
    ).newPage();
    await signInTo(page, 'Ada Admin', '/govee');
    await signInTo(phone, 'Bob Reader', '/govee');
    const slider = (p: Page) =>
      p.getByRole('group', { name: 'Reading lamp' }).getByRole('slider');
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

    await page.getByRole('searchbox').fill('reading');
    await expect(page.getByRole('switch')).toHaveCount(1);
    await page.getByRole('link', { name: 'Reading lamp' }).click();
    await expect(page).toHaveURL(/resource\/govee-light-aabbccddeeff0002/);
  });

  test('a template sets the lights that were picked', async ({ page }) => {
    await signInTo(
      page,
      'Ada Admin',
      '/create/templates/default/set-govee-lights',
    );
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
      `/create/templates/default/set-govee-lights?formData=${encodeURIComponent(
        JSON.stringify({
          targets: ['resource:default/govee-light-aabbccddeeff0003'],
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
});
