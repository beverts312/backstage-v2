import { expect, Page, test } from '@playwright/test';

/**
 * The hue plugin against its dev app and packages/dev-backend, which has a
 * fake bridge and an entity for each thing on it.
 */

/** Signs in through the dev app's user picker, in this page's own tab. */
async function signInTo(page: Page, name: string, path: string) {
  await page.goto(path);
  await page.getByRole('button', { name: `Sign in as ${name}` }).click();
}

const signInAs = (page: Page, name: string, entity: string) =>
  signInTo(page, name, `/catalog/default/resource/${entity}`);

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

  test('the page has all lights by room, in sync between browsers', async ({
    page,
    browser,
  }) => {
    const phone = await (
      await browser.newContext({ viewport: { width: 375, height: 700 } })
    ).newPage();
    await signInTo(page, 'Ada Admin', '/hue');
    await signInTo(phone, 'Bob Reader', '/hue');
    const lamp = (p: Page) => p.getByRole('group', { name: 'Desk lamp' });
    const slider = (p: Page) => lamp(p).getByRole('slider');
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
    // The whole room.
    const room = page.getByRole('group', { name: 'All of Office' });
    // The bridge tells about a room a moment after its lights.
    await expect(room.getByRole('switch')).toBeChecked(live);
    await room.getByRole('switch').focus();
    await page.keyboard.press('Space');
    await expect(lamp(phone).getByRole('switch')).not.toBeChecked(live);
    await expect(lamp(page).getByRole('switch')).not.toBeChecked(live);

    // Nothing is cut off on a phone.
    const overflow = await phone.evaluate(
      () => document.documentElement.scrollWidth - window.innerWidth,
    );
    expect(overflow).toBeLessThanOrEqual(0);

    await page.getByRole('searchbox').fill('desk');
    await expect(page.getByRole('switch')).toHaveCount(1);
    await page.getByRole('link', { name: 'Desk lamp' }).click();
    await expect(page).toHaveURL(/resource\/hue-light-000000000002/);
  });

  test('a template sets the lights that were picked', async ({ page }) => {
    await signInTo(
      page,
      'Ada Admin',
      '/create/templates/default/set-hue-lights',
    );
    await page.getByRole('combobox').first().click();
    // Only what can be controlled is offered.
    await expect(page.getByRole('option', { name: 'Office' })).toBeVisible();
    await expect(
      page.getByRole('option', { name: 'Office switch' }),
    ).toHaveCount(0);
    await page.getByRole('option', { name: 'Desk lamp' }).click();
    await page.keyboard.press('Escape');
    await page.getByLabel('Brightness').fill('35');
    await page.getByRole('button', { name: 'Review' }).click();
    await page.getByRole('button', { name: 'Create' }).last().click();
    await expect(page.getByText('Desk lamp is on')).toBeVisible();

    await page.goto('/catalog/default/resource/hue-light-000000000002');
    await expect(brightness(page)).toHaveValue('35');
    await expect(power(page)).toBeChecked();
  });

  test('a light signals the result of a template', async ({
    page,
    browser,
  }) => {
    const lamp = await (await browser.newContext()).newPage();
    await signInAs(lamp, 'Bob Reader', 'hue-light-000000000002');
    const run = async (component: string) => {
      const formData = JSON.stringify({
        component,
        light: 'resource:default/hue-light-000000000002',
      });
      const path = `/create/templates/default/signal-with-hue?formData=${encodeURIComponent(
        formData,
      )}`;
      await page.goto(path);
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
