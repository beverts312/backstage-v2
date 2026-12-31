import { expect, Locator, Page, test } from '@playwright/test';

/**
 * Nest in the smart home plugin, against the fake account of packages/dev-backend.
 *
 * The fake has Google's limits: five commands a minute for a thermostat, and ten
 * for all of them. So these tests change as little as they can.
 */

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

const UPSTAIRS = '/catalog/default/device/nest-thermostat-b543f3bea8c8';
const PAGE = '/smart-home?vendor=Nest';
const TEMPLATE = '/create/templates/default/set-thermostats';

const thermostat = (page: Page, name: string) =>
  page.getByRole('group', { name, exact: true });
const target = (page: Page | Locator, name = 'Heat to') =>
  page.getByRole('group', { name, exact: true });
const higher = (page: Page) =>
  page.getByRole('button', { name: 'Heat to: higher' });
const eco = (page: Page) => page.getByRole('switch', { name: 'Eco' });

// Well under the 30 seconds after which the state is refreshed anyway, so this
// only passes if signals work.
const live = { timeout: 10_000 };

test.describe('nest', () => {
  // The tests share one fake account.
  test.describe.configure({ mode: 'serial' });

  test('an admin sets the temperature and eco, and others see it', async ({
    page,
    browser,
  }) => {
    const other = await (await browser.newContext()).newPage();
    await signInTo(page, 'Ada Admin', UPSTAIRS);
    await signInTo(other, 'Bob Reader', UPSTAIRS);
    await expect(higher(page)).toBeEnabled();
    await expect(higher(other)).toBeDisabled();
    await expect(other.getByText('but not control it')).toBeVisible();

    // It is not the same when a test is run again.
    const text = await target(page).innerText();
    const before = parseFloat(/([\d.]+) °C/.exec(text)![1]);
    let commands = 0;
    page.on('request', request => {
      commands += request.method() === 'PATCH' ? 1 : 0;
    });
    await higher(page).click();
    await higher(page).click();
    const after = `${before + 1} °C`;
    await expect(target(page)).toContainText(after);
    await expect(target(other)).toContainText(after, live);
    expect(commands).toBe(1);

    await eco(page).focus();
    await page.keyboard.press('Space');
    await expect(eco(other)).toBeChecked(live);
    await expect(page.getByText('Eco keeps its own')).toBeVisible();
    await expect(higher(page)).toBeDisabled();
    await page.keyboard.press('Space');
    await expect(eco(other)).not.toBeChecked(live);
    await expect(higher(page)).toBeEnabled();
  });

  test('the page has all thermostats, in sync between browsers', async ({
    page,
    browser,
  }) => {
    const phone = await (
      await browser.newContext({ viewport: { width: 375, height: 700 } })
    ).newPage();
    await signInTo(page, 'Ada Admin', PAGE);
    await signInTo(phone, 'Bob Reader', PAGE);
    const cool = (p: Page) =>
      thermostat(p, 'Living room').getByRole('radio', {
        name: 'Cool',
        exact: true,
      });
    await expect(cool(page)).toBeEnabled();
    await expect(cool(phone)).toBeDisabled();
    await cool(page).click();
    await expect(cool(phone)).toBeChecked(live);
    await expect(
      target(thermostat(page, 'Living room'), 'Cool to'),
    ).toBeVisible();

    const garage = thermostat(page, 'Garage');
    await expect(garage.getByText('Offline')).toBeVisible();
    await expect(garage.getByRole('switch', { name: 'Eco' })).toBeDisabled();

    // Nothing is cut off on a phone.
    const overflow = await phone.evaluate(
      () => document.documentElement.scrollWidth - window.innerWidth,
    );
    expect(overflow).toBeLessThanOrEqual(0);

    await page.getByRole('link', { name: 'Upstairs' }).click();
    await expect(page).toHaveURL(new RegExp(`${UPSTAIRS}$`));
  });

  test('a template sets the thermostats that were picked', async ({ page }) => {
    await signInTo(page, 'Ada Admin', TEMPLATE);
    for (const name of ['Upstairs', 'Living room']) {
      await page.getByRole('combobox').first().click();
      await page
        .getByRole('option', { name: new RegExp(name) })
        .first()
        .click();
      await page.keyboard.press('Escape');
    }
    await page.getByRole('radio', { name: 'Heat', exact: true }).click();
    await page.getByLabel('Temperature').fill('70');
    await page.getByRole('radio', { name: '°F' }).click();
    await page.getByRole('button', { name: 'Review' }).click();
    await page.getByRole('button', { name: 'Create' }).last().click();
    await expect(page.getByText('Upstairs is set to heat')).toBeVisible();
    await expect(page.getByText('Living room is set to heat')).toBeVisible();

    await page.goto(PAGE);
    await expect(thermostat(page, 'Living room')).toContainText('70 °F');
    // 70 °F is 21.1 °C, and this one shows half degrees Celsius.
    await expect(thermostat(page, 'Upstairs')).toContainText('21 °C');
  });

  test('a template fails for a user who may not control thermostats', async ({
    page,
  }) => {
    const formData = {
      targets: ['device:default/nest-thermostat-b543f3bea8c8'],
      setting: 'off',
    };
    await signInTo(
      page,
      'Bob Reader',
      `${TEMPLATE}?formData=${encodeURIComponent(JSON.stringify(formData))}`,
    );
    await page.getByRole('button', { name: 'Review' }).click();
    await page.getByRole('button', { name: 'Create' }).last().click();
    await expect(page.getByText(/403 Forbidden/).first()).toBeVisible();

    await page.goto(UPSTAIRS);
    await expect(
      page.getByRole('radio', { name: 'Heat', exact: true }),
    ).toBeChecked();
  });

  test('a room is suggested from the app, and one is on the floor plan', async ({
    page,
  }) => {
    await signInTo(page, 'Ada Admin', PAGE);
    await expect(
      page
        .getByRole('region', { name: 'Living room', exact: true })
        .getByRole('group', { name: 'Living room', exact: true }),
    ).toBeVisible();
    await expect(thermostat(page, 'Garage')).toContainText(
      'Suggested room: Garage',
    );

    await page.goto(
      '/catalog/default/place/example-house/plan?vendor=Nest&view=2d',
    );
    await page
      .getByRole('link', { name: 'Living room, in Living room' })
      .first()
      .click();
    const overlay = page.getByRole('dialog', { name: 'Living room' });
    await expect(overlay.getByRole('switch', { name: 'Eco' })).toBeEnabled();
  });
});
